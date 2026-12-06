import {
	type GameId,
	gameCounterTable,
	gameTable,
	type PlayerId,
	type PlayerSeat,
	playerCardTable,
	playerTable,
	type RoundNo,
	roundTable,
	roundThemeTable,
	submissionTable,
	voteTable,
} from "@repo/db/schemas";
import { asc, count, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { createTestDbClient } from "../../__tests__/createTestDbClient";
import { GameService } from "./GameService";

describe("GameService", () => {
	const db = createTestDbClient();
	const gameService = new GameService(db);

	const getFinishedCount = async (): Promise<number | undefined> => {
		const [counter] = await db
			.select({ count: gameCounterTable.count })
			.from(gameCounterTable)
			.where(eq(gameCounterTable.status, "finished"));
		return counter?.count;
	};

	const insertGame = async (
		status: "waiting" | "active" | "finished",
	): Promise<GameId> => {
		const [game] = await db
			.insert(gameTable)
			.values({
				isPrivate: false,
				password: null,
				status,
				timeLimit: 30,
				title: "テストゲーム",
			})
			.returning({ id: gameTable.id });
		return game.id;
	};

	/**
	 * プレイヤーを作成する（席順で返す）
	 */
	const insertPlayers = async ({
		gameId,
		playerCount,
	}: {
		gameId: GameId;
		playerCount: number;
	}): Promise<PlayerId[]> => {
		const players = await db
			.insert(playerTable)
			.values(
				Array.from({ length: playerCount }, (_, i) => ({
					gameId,
					gameTokenHash: crypto.randomUUID(),
					playerName: `プレイヤー${i + 1}`,
					seat: (i + 1) as PlayerSeat,
				})),
			)
			.returning({ id: playerTable.id, seat: playerTable.seat });
		return players.sort((a, b) => a.seat - b.seat).map((player) => player.id);
	};

	/**
	 * ラウンドを作成し、全プレイヤーの提出と投票を作成する
	 * votedPlayerIndexes: 各プレイヤーが投票した提出のプレイヤーのインデックス
	 */
	const insertRound = async ({
		gameId,
		playerIds,
		roundNo,
		votedPlayerIndexes,
	}: {
		gameId: GameId;
		playerIds: PlayerId[];
		roundNo: RoundNo;
		votedPlayerIndexes: number[];
	}): Promise<void> => {
		const [round] = await db
			.insert(roundTable)
			.values({ gameId, roundNo })
			.returning({ id: roundTable.id });
		const submissions = await db
			.insert(submissionTable)
			.values(
				playerIds.map((playerId) => ({
					playerId,
					position: "prefix" as const,
					roundId: round.id,
				})),
			)
			.returning({
				id: submissionTable.id,
				playerId: submissionTable.playerId,
			});
		if (votedPlayerIndexes.length === 0) return;

		await db.insert(voteTable).values(
			votedPlayerIndexes.map((votedPlayerIndex, voterIndex) => {
				const submission = submissions.find(
					(submission) => submission.playerId === playerIds[votedPlayerIndex],
				);
				if (!submission) throw new Error("提出が見つかりません");
				return {
					playerId: playerIds[voterIndex],
					roundId: round.id,
					submissionId: submission.id,
				};
			}),
		);
	};

	const getWinnerFlags = async (gameId: GameId): Promise<boolean[]> => {
		const players = await db
			.select({ isWinner: playerTable.isWinner })
			.from(playerTable)
			.where(eq(playerTable.gameId, gameId))
			.orderBy(asc(playerTable.seat));
		return players.map((player) => player.isWinner);
	};

	beforeEach(async () => {
		await db.delete(voteTable);
		await db.delete(playerCardTable);
		await db.delete(submissionTable);
		await db.delete(roundThemeTable);
		await db.delete(roundTable);
		await db.delete(playerTable);
		await db.delete(gameTable);
		await db.delete(gameCounterTable);
		await db.insert(gameCounterTable).values({ count: 5, status: "finished" });
	});

	describe("initializeGame", () => {
		/**
		 * プレイヤーごとの手持ち牌IDを比較しやすい形に変換する
		 */
		const toCardIdsByPlayer = (
			players: { id: PlayerId; cards: { id: string }[] }[],
		): { cardIds: string[]; id: PlayerId }[] =>
			players.map((player) => ({
				cardIds: player.cards.map((card) => card.id).sort(),
				id: player.id,
			}));

		test("4ラウンド・テーマ牌・各プレイヤー7枚の手持ち牌を作成し、DBと同じ内容を返す", async () => {
			const gameId = await insertGame("active");
			const playerIds = await insertPlayers({ gameId, playerCount: 4 });

			const result = await gameService.initializeGame({ gameId });

			// 各ラウンドにテーマ牌が1枚ずつ紐づき、返り値のラウンド番号とテーマ牌の対応がDBと一致する
			const roundThemes = await db
				.select({ roundNo: roundTable.roundNo, text: roundThemeTable.text })
				.from(roundTable)
				.innerJoin(roundThemeTable, eq(roundThemeTable.roundId, roundTable.id))
				.where(eq(roundTable.gameId, gameId))
				.orderBy(asc(roundTable.roundNo));
			expect(roundThemes.map((roundTheme) => roundTheme.roundNo)).toEqual([
				1, 2, 3, 4,
			]);
			expect(result.themes).toEqual(
				new Map(
					roundThemes.map((roundTheme) => [
						roundTheme.roundNo,
						roundTheme.text,
					]),
				),
			);

			// 手持ち牌は未使用の状態で各プレイヤーに7枚ずつ配られ、返り値の手持ち牌がDBと一致する
			const cards = await db
				.select({
					id: playerCardTable.id,
					playerId: playerCardTable.playerId,
					roundId: playerCardTable.roundId,
					submissionId: playerCardTable.submissionId,
					text: playerCardTable.text,
				})
				.from(playerCardTable)
				.where(eq(playerCardTable.gameId, gameId));
			expect(cards).toHaveLength(28);
			expect(
				cards.every(
					(card) => card.roundId === null && card.submissionId === null,
				),
			).toBe(true);

			expect(result.players.map((player) => player.id)).toEqual(playerIds);
			for (const player of result.players) {
				const playerCards = cards.filter((card) => card.playerId === player.id);
				expect(playerCards).toHaveLength(7);
				expect(player.cards).toHaveLength(7);
				expect(player.cards).toEqual(
					expect.arrayContaining(
						playerCards.map((card) => ({
							id: card.id,
							used: false,
							word: card.text,
						})),
					),
				);
			}

			// テーマ牌と手持ち牌の単語は重複しない
			const words = [
				...roundThemes.map((roundTheme) => roundTheme.text),
				...cards.map((card) => card.text),
			];
			expect(new Set(words).size).toBe(32);
		});

		test("既に初期化済みの場合はデータを重複作成せず、初回と同じ内容を返す", async () => {
			const gameId = await insertGame("active");
			await insertPlayers({ gameId, playerCount: 4 });

			const first = await gameService.initializeGame({ gameId });
			const second = await gameService.initializeGame({ gameId });

			const [roundCount] = await db
				.select({ count: count() })
				.from(roundTable)
				.where(eq(roundTable.gameId, gameId));
			const [cardCount] = await db
				.select({ count: count() })
				.from(playerCardTable)
				.where(eq(playerCardTable.gameId, gameId));
			expect(roundCount?.count).toBe(4);
			expect(cardCount?.count).toBe(28);

			expect(second.themes).toEqual(first.themes);
			expect(toCardIdsByPlayer(second.players)).toEqual(
				toCardIdsByPlayer(first.players),
			);
		});

		test("プレイヤーが4人未満の場合は409エラーになり、ラウンドを作成しない", async () => {
			const gameId = await insertGame("active");
			await insertPlayers({ gameId, playerCount: 3 });

			await expect(
				gameService.initializeGame({ gameId }),
			).rejects.toMatchObject({ status: 409 });

			const [roundCount] = await db
				.select({ count: count() })
				.from(roundTable)
				.where(eq(roundTable.gameId, gameId));
			expect(roundCount?.count).toBe(0);
		});
	});

	describe("endGame", () => {
		test.each(["waiting", "active"] as const)(
			"%sのゲームを終了すると終了済みゲーム数が1加算される",
			async (status) => {
				const gameId = await insertGame(status);

				await gameService.endGame({ gameId });

				const [game] = await db
					.select({ status: gameTable.status })
					.from(gameTable)
					.where(eq(gameTable.id, gameId));
				expect(game?.status).toBe("finished");
				expect(await getFinishedCount()).toBe(6);
			},
		);

		test("既に終了済みのゲームに対して呼んでも終了済みゲーム数は変わらない", async () => {
			const gameId = await insertGame("finished");

			await gameService.endGame({ gameId });

			expect(await getFinishedCount()).toBe(5);
		});

		test("同じゲームに対して複数回呼んでも1回分しか加算されない", async () => {
			const gameId = await insertGame("active");

			await gameService.endGame({ gameId });
			await gameService.endGame({ gameId });

			expect(await getFinishedCount()).toBe(6);
		});

		test("ラウンド勝利数が最も多いプレイヤーが勝者として保存される", async () => {
			const gameId = await insertGame("active");
			const playerIds = await insertPlayers({ gameId, playerCount: 4 });
			// ラウンド1,2はプレイヤー1、ラウンド3はプレイヤー2が最多得票
			await insertRound({
				gameId,
				playerIds,
				roundNo: 1,
				votedPlayerIndexes: [1, 0, 0, 0],
			});
			await insertRound({
				gameId,
				playerIds,
				roundNo: 2,
				votedPlayerIndexes: [1, 0, 0, 2],
			});
			await insertRound({
				gameId,
				playerIds,
				roundNo: 3,
				votedPlayerIndexes: [1, 0, 1, 1],
			});

			await gameService.endGame({ gameId });

			expect(await getWinnerFlags(gameId)).toEqual([true, false, false, false]);
		});

		test("ラウンド勝利数が同率1位のプレイヤーは全員が勝者として保存される", async () => {
			const gameId = await insertGame("active");
			const playerIds = await insertPlayers({ gameId, playerCount: 4 });
			// ラウンド1はプレイヤー1、ラウンド2はプレイヤー1と3が同率、ラウンド3はプレイヤー3
			await insertRound({
				gameId,
				playerIds,
				roundNo: 1,
				votedPlayerIndexes: [1, 0, 0, 0],
			});
			await insertRound({
				gameId,
				playerIds,
				roundNo: 2,
				votedPlayerIndexes: [2, 0, 0, 2],
			});
			await insertRound({
				gameId,
				playerIds,
				roundNo: 3,
				votedPlayerIndexes: [2, 2, 3, 2],
			});

			await gameService.endGame({ gameId });

			expect(await getWinnerFlags(gameId)).toEqual([true, false, true, false]);
		});

		test("全ラウンドで投票がない場合は勝者なしとなる", async () => {
			const gameId = await insertGame("active");
			const playerIds = await insertPlayers({ gameId, playerCount: 4 });
			await insertRound({
				gameId,
				playerIds,
				roundNo: 1,
				votedPlayerIndexes: [],
			});

			await gameService.endGame({ gameId });

			expect(await getWinnerFlags(gameId)).toEqual([
				false,
				false,
				false,
				false,
			]);
		});

		test("既に終了済みのゲームに対して呼んでも勝者は更新されない", async () => {
			const gameId = await insertGame("finished");
			const playerIds = await insertPlayers({ gameId, playerCount: 4 });
			await insertRound({
				gameId,
				playerIds,
				roundNo: 1,
				votedPlayerIndexes: [1, 0, 0, 0],
			});

			await gameService.endGame({ gameId });

			expect(await getWinnerFlags(gameId)).toEqual([
				false,
				false,
				false,
				false,
			]);
		});

		test("他のゲームのプレイヤーの勝者は変わらない", async () => {
			const gameId = await insertGame("active");
			const otherGameId = await insertGame("active");
			const playerIds = await insertPlayers({ gameId, playerCount: 4 });
			await insertPlayers({ gameId: otherGameId, playerCount: 4 });
			await insertRound({
				gameId,
				playerIds,
				roundNo: 1,
				votedPlayerIndexes: [1, 0, 0, 0],
			});

			await gameService.endGame({ gameId });

			expect(await getWinnerFlags(otherGameId)).toEqual([
				false,
				false,
				false,
				false,
			]);
		});
	});

	describe("calculateWinnersAndWinCountsFromRoundWinners", () => {
		const [playerA, playerB, playerC] = [
			crypto.randomUUID(),
			crypto.randomUUID(),
			crypto.randomUUID(),
		] as PlayerId[];

		test("ラウンド勝利数が最も多いプレイヤーのみが勝者になる", () => {
			const result = GameService.calculateWinnersAndWinCountsFromRoundWinners({
				winnerPlayerIdsPerRound: [[playerA], [playerB], [playerA], []],
			});

			expect(result.winnerPlayerIds).toEqual([playerA]);
			expect(result.winCountByPlayer.get(playerA)).toBe(2);
			expect(result.winCountByPlayer.get(playerB)).toBe(1);
		});

		test("同率1位が複数いる場合は全員が勝者になる", () => {
			const result = GameService.calculateWinnersAndWinCountsFromRoundWinners({
				winnerPlayerIdsPerRound: [
					[playerA, playerB],
					[playerC],
					[playerB],
					[playerA],
				],
			});

			expect(result.winnerPlayerIds).toEqual([playerA, playerB]);
		});

		test("全ラウンドで勝者がいない場合は勝者なしになる", () => {
			const result = GameService.calculateWinnersAndWinCountsFromRoundWinners({
				winnerPlayerIdsPerRound: [[], [], [], []],
			});

			expect(result.winnerPlayerIds).toEqual([]);
			expect(result.winCountByPlayer.size).toBe(0);
		});
	});
});
