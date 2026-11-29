import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

import rankingRouter from "../src/routes/ranking.routes.ts";
import { notFound, errorHandler } from "../src/middlewares/error.middleware.ts";

// Datos que nos devolvería la agregación de MongoDB.
interface RankingPlayer {
    username: string;
    totalPoints: number;
    completedCases: number;
}

// Simulamos aggregate(): no necesitamos conectar MongoDB ni modificar partidas reales.
const aggregateMock = vi.hoisted(() =>
    vi.fn((_pipeline: unknown) => Promise.resolve([] as RankingPlayer[]))
);

vi.mock("../src/models/session.model.ts", () => ({
    SessionModel: { aggregate: aggregateMock }
}));

// El ranking consulta el nombre real de la colección de usuarios mediante Mongoose.
vi.mock("../src/models/user.model.ts", () => ({
    UserModel: { collection: { name: "users" } }
}));

// Montamos la misma ruta pública sin arrancar el servidor real.
const app = express();
app.use(express.json());
app.use("/api/ranking", rankingRouter);
app.use(notFound);
app.use(errorHandler);

beforeEach(() => {
    aggregateMock.mockReset();
    aggregateMock.mockResolvedValue([]);
});

// Recupera las etapas enviadas a aggregate() para comprobar las reglas del ranking.
const getPipeline = async () => {
    await request(app).get("/api/ranking");
    expect(aggregateMock).toHaveBeenCalledOnce();
    return aggregateMock.mock.calls[0]![0] as Record<string, unknown>[];
};

describe("GET /api/ranking - respuesta pública", () => {
    it("devuelve 200 y las puntuaciones con sus posiciones", async () => {
        aggregateMock.mockResolvedValue([
            { username: "sofia", totalPoints: 26, completedCases: 6 },
            { username: "mateo", totalPoints: 24, completedCases: 6 },
            { username: "ana", totalPoints: 4, completedCases: 1 }
        ]);

        const response = await request(app).get("/api/ranking");

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([
            { position: 1, username: "sofia", totalPoints: 26, completedCases: 6 },
            { position: 2, username: "mateo", totalPoints: 24, completedCases: 6 },
            { position: 3, username: "ana", totalPoints: 4, completedCases: 1 }
        ]);
        expect(aggregateMock).toHaveBeenCalledOnce();
    });

    it("permite consultar el ranking sin iniciar sesión", async () => {
        const response = await request(app).get("/api/ranking");

        expect(response.status).toBe(200);
        expect(response.body).toEqual({ data: [] });
    });

    it("devuelve un array vacío si no hay jugadores puntuados", async () => {
        const response = await request(app).get("/api/ranking");

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([]);
    });

    it("solo devuelve los campos públicos del ranking", async () => {
        aggregateMock.mockResolvedValue([
            { username: "ana", totalPoints: 5, completedCases: 1 }
        ]);

        const response = await request(app).get("/api/ranking");
        const player = response.body.data[0];

        expect(Object.keys(player).sort()).toEqual([
            "completedCases", "position", "totalPoints", "username"
        ]);
        expect(JSON.stringify(response.body)).not.toContain("passwordHash");
        expect(JSON.stringify(response.body)).not.toContain("email");
    });

    it("devuelve 500 sin revelar detalles internos si falla la agregación", async () => {
        aggregateMock.mockRejectedValue(new Error("Error secreto de MongoDB"));
        const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

        try {
            const response = await request(app).get("/api/ranking");

            expect(response.status).toBe(500);
            expect(response.body.error).toBe("Error interno del servidor");
            expect(JSON.stringify(response.body)).not.toContain("Error secreto de MongoDB");
        } finally {
            consoleSpy.mockRestore();
        }
    });
});

describe("Ranking - reglas de la agregación de MongoDB", () => {
    it("aplica las etapas en el orden necesario", async () => {
        const pipeline = await getPipeline();

        expect(pipeline.map(stage => Object.keys(stage)[0])).toEqual([
            "$match", "$group", "$lookup", "$unwind", "$match", "$project", "$sort"
        ]);
    });

    it("solo contabiliza primeros intentos completados", async () => {
        const pipeline = await getPipeline();

        expect(pipeline[0]).toEqual({
            $match: { attempt: 1, status: "completed" }
        });
    });

    it("agrupa por usuario y suma puntos y casos completados", async () => {
        const pipeline = await getPipeline();

        expect(pipeline[1]).toEqual({
            $group: {
                _id: "$userId",
                totalPoints: { $sum: "$pointsEarned" },
                completedCases: { $sum: 1 }
            }
        });
    });

    it("relaciona las partidas con la colección de usuarios", async () => {
        const pipeline = await getPipeline();

        expect(pipeline[2]).toEqual({
            $lookup: {
                from: "users",
                localField: "_id",
                foreignField: "_id",
                as: "player"
            }
        });
        expect(pipeline[3]).toEqual({ $unwind: "$player" });
    });

    it("excluye a los administradores del ranking", async () => {
        const pipeline = await getPipeline();

        expect(pipeline[4]).toEqual({
            $match: { "player.role": "user" }
        });
    });

    it("proyecta solo nombre, puntos y casos completados", async () => {
        const pipeline = await getPipeline();

        expect(pipeline[5]).toEqual({
            $project: {
                _id: 0,
                username: "$player.username",
                totalPoints: 1,
                completedCases: 1
            }
        });
    });

    it("ordena por puntos, luego casos completados y finalmente nombre", async () => {
        const pipeline = await getPipeline();

        expect(pipeline[6]).toEqual({
            $sort: {
                totalPoints: -1,
                completedCases: -1,
                username: 1
            }
        });
    });
});
