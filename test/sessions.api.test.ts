
import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";

import router from "../src/routes/router.ts";
import { notFound, errorHandler } from "../src/middlewares/error.middleware.ts";
import { getSessionById, getSessionsByUserId } from "../src/repositories/session.repository.ts";
import { SessionModel } from "../src/models/session.model.ts";
import { env } from "../src/config/env.ts";

// REPOSITORIO SIMULADO
// Probamos las rutas y el controlador sin consultar MongoDB.
vi.mock("../src/repositories/session.repository.ts", () => ({
    getSessionById: vi.fn(),
    getSessionsByUserId: vi.fn()
}));

// DATOS DE PRUEBA
// Utilizamos identificadores válidos, pero ficticios.
const ANA_ID = "507f1f77bcf86cd799439011";
const LUIS_ID = "507f1f77bcf86cd799439012";
const CASE_ID = "507f1f77bcf86cd799439013";
const SESSION_ID = "507f1f77bcf86cd799439014";
const MISSING_SESSION_ID = "507f1f77bcf86cd799439015";

// Creamos un JWT válido para el usuario indicado.
function createTestToken(userId: string) {
    return jwt.sign({
        userId,
        username: userId === ANA_ID ? "ana" : "luis",
        role: "user"
    }, env.JWT_SECRET, { expiresIn: "1h" });
}

// Creamos una partida en memoria.
// No la guardamos en MongoDB.
function createTestSession(userId: string) {
    return new SessionModel({
        _id: new Types.ObjectId(SESSION_ID),
        userId: new Types.ObjectId(userId),
        caseId: new Types.ObjectId(CASE_ID),
        attempt: 2,
        currentFile: 3,
        currentEnigma: 3,
        remainingLives: 3,
        status: "completed",
        pointsEarned: 0,
        finishedAt: new Date("2026-10-14T22:39:22.526Z")
    });
}

// APLICACIÓN EXPRESS PARA LOS TESTS
// No importamos index.ts porque conectaría con MongoDB
// y arrancaría el servidor.
const app = express();

app.use(express.json());
app.use(cookieParser());
app.use("/api", router);
app.use(notFound);
app.use(errorHandler);

// Limpiamos los mocks antes de cada prueba.
beforeEach(() => {
    vi.resetAllMocks();
});

// CONSULTAR UNA PARTIDA POR ID
describe("GET /api/sessions/:id", () => {

    it("rechaza la consulta si el usuario no está autenticado", async () => {
        const response = await request(app)
            .get(`/api/sessions/${SESSION_ID}`);

        expect(response.status).toBe(401);
        expect(response.body.error).toBe("No has iniciado sesión");

        // Sin autenticación no debemos consultar MongoDB.
        expect(getSessionById).not.toHaveBeenCalled();
    });

    it("rechaza un identificador de partida incorrecto", async () => {
        const token = createTestToken(ANA_ID);

        const response = await request(app)
            .get("/api/sessions/id-invalido")
            .set("Cookie", `token=${token}`);

        expect(response.status).toBe(400);
        expect(response.body.error).toBe(
            "El identificador de la partida no es válido"
        );

        // No consultamos MongoDB si el ID tiene un formato incorrecto.
        expect(getSessionById).not.toHaveBeenCalled();
    });

    it("devuelve 404 si la partida no existe", async () => {
        const token = createTestToken(ANA_ID);

        // Simulamos que MongoDB no encuentra la partida.
        vi.mocked(getSessionById).mockResolvedValue(null);

        const response = await request(app)
            .get(`/api/sessions/${MISSING_SESSION_ID}`)
            .set("Cookie", `token=${token}`);

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Partida no encontrada");

        // El ID es válido, por eso sí consultamos el repositorio.
        expect(getSessionById).toHaveBeenCalledWith(
            MISSING_SESSION_ID
        );
    });

    it("devuelve 200 si la partida pertenece al usuario autenticado", async () => {
        const token = createTestToken(ANA_ID);

        // Simulamos una partida que pertenece a Ana.
        const session = createTestSession(ANA_ID);
        vi.mocked(getSessionById).mockResolvedValue(session);

        const response = await request(app)
            .get(`/api/sessions/${SESSION_ID}`)
            .set("Cookie", `token=${token}`);

        expect(response.status).toBe(200);
        expect(getSessionById).toHaveBeenCalledWith(SESSION_ID);

        // Comprobamos los datos de la partida.
        expect(response.body.data._id).toBe(SESSION_ID);
        expect(response.body.data.userId).toBe(ANA_ID);
        expect(response.body.data.attempt).toBe(2);
        expect(response.body.data.remainingLives).toBe(3);
        expect(response.body.data.status).toBe("completed");
        expect(response.body.data.pointsEarned).toBe(0);
    });

    it("devuelve 404 si la partida pertenece a otro usuario", async () => {
        // Ana inicia sesión.
        const token = createTestToken(ANA_ID);

        // Pero la partida que buscamos pertenece a Luis.
        const session = createTestSession(LUIS_ID);
        vi.mocked(getSessionById).mockResolvedValue(session);

        const response = await request(app)
            .get(`/api/sessions/${SESSION_ID}`)
            .set("Cookie", `token=${token}`);

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Partida no encontrada");

        // La partida existe, pero no se deben mostrar sus datos.
        expect(response.body).not.toHaveProperty("data");
        expect(getSessionById).toHaveBeenCalledWith(SESSION_ID);
    });

    it("devuelve 500 sin mostrar detalles internos si falla MongoDB", async () => {
        const token = createTestToken(ANA_ID);

        // Simulamos un fallo inesperado del repositorio.
        vi.mocked(getSessionById).mockRejectedValue(
            new Error("Error secreto de MongoDB")
        );

        // Evitamos mostrar el error esperado en la consola del test.
        const consoleSpy = vi.spyOn(console, "error")
            .mockImplementation(() => {});

        try {
            const response = await request(app)
                .get(`/api/sessions/${SESSION_ID}`)
                .set("Cookie", `token=${token}`);

            expect(response.status).toBe(500);
            expect(response.body.error).toBe(
                "Error interno del servidor"
            );

            // No debemos enseñar detalles internos al cliente.
            expect(JSON.stringify(response.body))
                .not.toContain("Error secreto de MongoDB");
        } finally {
            consoleSpy.mockRestore();
        }
    });

});

// CONSULTAR TODAS MIS PARTIDAS
describe("GET /api/sessions", () => {
    it("devuelve 401 sin autenticación", async () => {
        const response = await request(app).get("/api/sessions");
        expect(response.status).toBe(401);
        expect(getSessionsByUserId).not.toHaveBeenCalled();
    });

    it("devuelve un array vacío si el usuario no tiene partidas", async () => {
        vi.mocked(getSessionsByUserId).mockResolvedValue([]);
        const response = await request(app).get("/api/sessions")
            .set("Cookie", `token=${createTestToken(ANA_ID)}`);
        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([]);
        expect(getSessionsByUserId).toHaveBeenCalledWith(ANA_ID);
    });

    it.each([ANA_ID, LUIS_ID])("consulta las partidas del usuario autenticado %s", async (userId) => {
        const session = createTestSession(userId);
        vi.mocked(getSessionsByUserId).mockResolvedValue([session]);
        const response = await request(app).get("/api/sessions")
            .set("Cookie", `token=${createTestToken(userId)}`);
        expect(response.status).toBe(200);
        expect(getSessionsByUserId).toHaveBeenCalledExactlyOnceWith(userId);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].userId).toBe(userId);
        expect(response.body.data[0]._id).toBe(SESSION_ID);
    });
});
