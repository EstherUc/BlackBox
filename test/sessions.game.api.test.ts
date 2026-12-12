import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";

import router from "../src/routes/router.ts";
import { notFound, errorHandler } from "../src/middlewares/error.middleware.ts";
import { env } from "../src/config/env.ts";
import { CaseModel } from "../src/models/case.model.ts";
import { SessionModel, type ISession } from "../src/models/session.model.ts";
import {
    getCaseById, getCaseByOrder, getCaseForGameById, getCaseWithAnswersById
} from "../src/repositories/case.repository.ts";
import {
    getSessionById, getActiveSession, getLastSession, getCompletedSession,
    createSession, saveSession
} from "../src/repositories/session.repository.ts";

// Aislamos la API de MongoDB con mocks de sus repositorios.
vi.mock("../src/repositories/case.repository.ts", () => ({
    getCaseById: vi.fn(),
    getCaseByOrder: vi.fn(),
    getCaseForGameById: vi.fn(),
    getCaseWithAnswersById: vi.fn()
}));

vi.mock("../src/repositories/session.repository.ts", () => ({
    getSessionById: vi.fn(),
    getActiveSession: vi.fn(),
    getLastSession: vi.fn(),
    getCompletedSession: vi.fn(),
    createSession: vi.fn(),
    saveSession: vi.fn()
}));

const ANA_ID = "507f1f77bcf86cd799439011";
const LUIS_ID = "507f1f77bcf86cd799439012";
const CASE_ID = "507f1f77bcf86cd799439013";
const PREVIOUS_CASE_ID = "507f1f77bcf86cd799439016";
const SESSION_ID = "507f1f77bcf86cd799439014";

function createToken(userId = ANA_ID) {
    return jwt.sign({ userId, username: "ana", role: "user" },
        env.JWT_SECRET, { expiresIn: "1h" });
}

// Los documentos solo existen en memoria: no se guardan en la base de datos.
function createCaseDocument(order = 1) {
    return new CaseModel({
        _id: new Types.ObjectId(order === 1 ? PREVIOUS_CASE_ID : CASE_ID),
        code: `CASE_${String(order).padStart(2, "0")}`,
        order,
        title: "Caso de prueba",
        description: "Descripción de prueba",
        completionMessage: "Enhorabuena",
        image: "/images/cases/test.webp",
        files: Array.from({ length: 3 }, (_, fileIndex) => ({
            order: fileIndex + 1,
            title: `Expediente ${fileIndex + 1}`,
            intro: "Introducción del expediente",
            image: "/images/files/test.webp",
            enigmas: Array.from({ length: 3 }, (_, enigmaIndex) => ({
                order: enigmaIndex + 1,
                code: `F${fileIndex + 1}_E${enigmaIndex + 1}`,
                title: "Enigma de prueba",
                question: "¿Qué palabra desbloquea el enigma?",
                content: "Pista para el jugador",
                image: "/images/enigmas/test.png",
                answer: "CLAVE_SECRETA",
                explanation: "EXPLICACION_SECRETA"
            }))
        }))
    });
}

// Permite personalizar vidas, intento, progreso y estado de cada partida.
function createSessionDocument(overrides: Record<string, unknown> = {}) {
    return new SessionModel({
        _id: new Types.ObjectId(SESSION_ID),
        userId: new Types.ObjectId(ANA_ID),
        caseId: new Types.ObjectId(CASE_ID),
        attempt: 1,
        currentFile: 1,
        currentEnigma: 1,
        remainingLives: 6,
        status: "active",
        pointsEarned: 0,
        ...overrides
    });
}

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", router);
app.use(notFound);
app.use(errorHandler);

beforeEach(() => {
    vi.resetAllMocks();

    // Por defecto, no existe ninguna partida activa ni un intento anterior.
    vi.mocked(getActiveSession).mockResolvedValue(null);
    vi.mocked(getLastSession).mockResolvedValue(null);

    // El guardado se simula; podemos comprobar cómo quedó el documento.
    vi.mocked(saveSession).mockImplementation(async (session) => session);
});

describe("POST /api/sessions - Iniciar partida", () => {
    it("devuelve 401 sin autenticación", async () => {
        const response = await request(app)
            .post("/api/sessions")
            .send({ caseId: CASE_ID });

        expect(response.status).toBe(401);
        expect(getCaseById).not.toHaveBeenCalled();
    });

    it("devuelve 400 si el identificador de caso es inválido", async () => {
        const response = await request(app)
            .post("/api/sessions")
            .set("Cookie", `token=${createToken()}`)
            .send({ caseId: "abc" });

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("El identificador del caso no es válido");
    });

    it("devuelve 404 si el caso no existe", async () => {
        vi.mocked(getCaseById).mockResolvedValue(null);

        const response = await request(app)
            .post("/api/sessions")
            .set("Cookie", `token=${createToken()}`)
            .send({ caseId: CASE_ID });

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Caso no encontrado");
    });

    it("devuelve 409 si ya tiene una partida activa en ese caso", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());
        vi.mocked(getActiveSession).mockResolvedValue(createSessionDocument());

        const response = await request(app)
            .post("/api/sessions")
            .set("Cookie", `token=${createToken()}`)
            .send({ caseId: CASE_ID });

        expect(response.status).toBe(409);
        expect(response.body.error).toBe("Ya tienes una partida activa en este caso");
        expect(createSession).not.toHaveBeenCalled();
    });

    it("impide iniciar un caso si el caso anterior no existe", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument(2));
        vi.mocked(getCaseByOrder).mockResolvedValue(null);

        const response = await request(app)
            .post("/api/sessions")
            .set("Cookie", `token=${createToken()}`)
            .send({ caseId: CASE_ID });

        expect(response.status).toBe(403);
        expect(response.body.error).toBe("El caso anterior no está disponible");
    });

    it("impide iniciar un caso si no ha completado el anterior", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument(2));
        vi.mocked(getCaseByOrder).mockResolvedValue(createCaseDocument(1));
        vi.mocked(getCompletedSession).mockResolvedValue(null);

        const response = await request(app)
            .post("/api/sessions")
            .set("Cookie", `token=${createToken()}`)
            .send({ caseId: CASE_ID });

        expect(response.status).toBe(403);
        expect(response.body.error).toBe("Debes completar el caso anterior");
        expect(getCompletedSession).toHaveBeenCalledWith(ANA_ID, PREVIOUS_CASE_ID);
    });

    it("crea el primer intento con 6 vidas en el primer caso", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument(1));
        vi.mocked(createSession).mockImplementation(async (userId, caseId, attempt) =>
            new SessionModel({ userId, caseId, attempt })
        );

        const response = await request(app)
            .post("/api/sessions")
            .set("Cookie", `token=${createToken()}`)
            .send({ caseId: CASE_ID });

        expect(response.status).toBe(201);
        expect(response.body.data.attempt).toBe(1);
        expect(response.body.data.remainingLives).toBe(6);
        expect(response.body.data.status).toBe("active");
        expect(createSession).toHaveBeenCalledWith(ANA_ID, CASE_ID, 1);
    });

    it("permite un reintento sin partida activa y respetando el desbloqueo", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument(2));
        vi.mocked(getCaseByOrder).mockResolvedValue(createCaseDocument(1));
        vi.mocked(getCompletedSession).mockResolvedValue(createSessionDocument({ status: "completed", remainingLives: 4, pointsEarned: 4 }));
        vi.mocked(getLastSession).mockResolvedValue(createSessionDocument({ attempt: 2, status: "failed", remainingLives: 0 }));
        vi.mocked(createSession).mockImplementation(async (userId, caseId, attempt) =>
            new SessionModel({ userId, caseId, attempt })
        );

        const response = await request(app)
            .post("/api/sessions")
            .set("Cookie", `token=${createToken()}`)
            .send({ caseId: CASE_ID });

        expect(response.status).toBe(201);
        expect(response.body.data.attempt).toBe(3);
        expect(createSession).toHaveBeenCalledWith(ANA_ID, CASE_ID, 3);
    });
});

describe("GET /api/sessions/:id/enigma - Enigma actual", () => {
    it("devuelve 401 si no ha iniciado sesión", async () => {
        const response = await request(app).get(`/api/sessions/${SESSION_ID}/enigma`);

        expect(response.status).toBe(401);
        expect(getSessionById).not.toHaveBeenCalled();
    });

    it("devuelve 400 con un identificador incorrecto", async () => {
        const response = await request(app)
            .get("/api/sessions/id-invalido/enigma")
            .set("Cookie", `token=${createToken()}`);

        expect(response.status).toBe(400);
        expect(getSessionById).not.toHaveBeenCalled();
    });

    it("devuelve 404 si la partida es de otro usuario", async () => {
        vi.mocked(getSessionById).mockResolvedValue(createSessionDocument({ userId: new Types.ObjectId(LUIS_ID) }));

        const response = await request(app)
            .get(`/api/sessions/${SESSION_ID}/enigma`)
            .set("Cookie", `token=${createToken()}`);

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Partida no encontrada");
        expect(getCaseForGameById).not.toHaveBeenCalled();
    });

    it("devuelve 409 si la partida ha terminado", async () => {
        vi.mocked(getSessionById).mockResolvedValue(createSessionDocument({ status: "failed", remainingLives: 0 }));

        const response = await request(app)
            .get(`/api/sessions/${SESSION_ID}/enigma`)
            .set("Cookie", `token=${createToken()}`);

        expect(response.status).toBe(409);
        expect(response.body.error).toBe("La partida ya ha terminado");
    });

    it("devuelve 404 si el caso asociado ha desaparecido", async () => {
        vi.mocked(getSessionById).mockResolvedValue(createSessionDocument());
        vi.mocked(getCaseForGameById).mockResolvedValue(null);

        const response = await request(app)
            .get(`/api/sessions/${SESSION_ID}/enigma`)
            .set("Cookie", `token=${createToken()}`);

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Caso no encontrado");
    });

    it("muestra solamente el enigma actual, sin soluciones ni explicaciones", async () => {
        vi.mocked(getSessionById).mockResolvedValue(createSessionDocument({ currentFile: 2, currentEnigma: 3, remainingLives: 4 }));
        vi.mocked(getCaseForGameById).mockResolvedValue(createCaseDocument(2));

        const response = await request(app)
            .get(`/api/sessions/${SESSION_ID}/enigma`)
            .set("Cookie", `token=${createToken()}`);

        expect(response.status).toBe(200);
        expect(response.body.data.remainingLives).toBe(4);
        expect(response.body.data.file.order).toBe(2);
        expect(response.body.data.enigma.order).toBe(3);
        expect(response.body.data.enigma.code).toBe("F2_E3");
        expect(response.body.data.caseTitle).toBe("Caso de prueba");
        expect(response.body.data.caseImage).toBe("/images/cases/test.webp");
        expect(response.body.data.file.image).toBe("/images/files/test.webp");
        expect(response.body.data.enigma.image).toBe("/images/enigmas/test.png");
        expect(JSON.stringify(response.body)).not.toContain("Enhorabuena");
        expect(response.body.data.enigma.question).toBe("¿Qué palabra desbloquea el enigma?");
        expect(response.body.data).not.toHaveProperty("files");
        expect(response.body.data.enigma).not.toHaveProperty("answer");
        expect(response.body.data.enigma).not.toHaveProperty("explanation");
        expect(JSON.stringify(response.body)).not.toContain("CLAVE_SECRETA");
        expect(JSON.stringify(response.body)).not.toContain("EXPLICACION_SECRETA");
    });
});

describe("POST /api/sessions/:id/answer - Responder enigmas", () => {
    it("devuelve 401 sin autenticación", async () => {
        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(401);
        expect(getSessionById).not.toHaveBeenCalled();
    });

    it("devuelve 400 si el ID de partida es incorrecto", async () => {
        const response = await request(app)
            .post("/api/sessions/id-invalido/answer")
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(400);
        expect(getSessionById).not.toHaveBeenCalled();
    });

    it("devuelve 400 si la respuesta está vacía", async () => {
        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "   " });

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Debes enviar una respuesta válida");
        expect(getSessionById).not.toHaveBeenCalled();
    });

    it("devuelve 404 si la partida pertenece a otra persona", async () => {
        vi.mocked(getSessionById).mockResolvedValue(createSessionDocument({ userId: new Types.ObjectId(LUIS_ID) }));

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Partida no encontrada");
    });

    it("devuelve 409 si intenta responder después de finalizar", async () => {
        vi.mocked(getSessionById).mockResolvedValue(createSessionDocument({ status: "completed", pointsEarned: 6 }));

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(409);
        expect(response.body.error).toBe("La partida ya ha terminado");
        expect(saveSession).not.toHaveBeenCalled();
    });

    it("devuelve 404 si no encuentra el caso de la partida", async () => {
        vi.mocked(getSessionById).mockResolvedValue(createSessionDocument());
        vi.mocked(getCaseWithAnswersById).mockResolvedValue(null);

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Caso no encontrado");
    });

    it("una respuesta incorrecta resta una vida y no avanza", async () => {
        const session = createSessionDocument();
        vi.mocked(getSessionById).mockResolvedValue(session);
        vi.mocked(getCaseWithAnswersById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "respuesta incorrecta" });

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({ correct: false, remainingLives: 5, status: "active" });
        expect(session.currentFile).toBe(1);
        expect(session.currentEnigma).toBe(1);
        expect(session.pointsEarned).toBe(0);
        expect(saveSession).toHaveBeenCalledOnce();
        expect(JSON.stringify(response.body)).not.toContain("CLAVE_SECRETA");
    });

    it("al perder la última vida marca la partida como fallida", async () => {
        const session = createSessionDocument({ remainingLives: 1 });
        vi.mocked(getSessionById).mockResolvedValue(session);
        vi.mocked(getCaseWithAnswersById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "incorrecta" });

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual({ correct: false, remainingLives: 0, status: "failed" });
        expect(session.finishedAt).toBeInstanceOf(Date);
        expect(session.pointsEarned).toBe(0);
        expect(saveSession).toHaveBeenCalledOnce();
    });

    it("normaliza mayúsculas y espacios alrededor al comprobar la respuesta", async () => {
        const session = createSessionDocument();
        vi.mocked(getSessionById).mockResolvedValue(session);
        vi.mocked(getCaseWithAnswersById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "  clave_secreta  " });

        expect(response.status).toBe(200);
        expect(response.body.data.correct).toBe(true);
        expect(response.body.data.currentFile).toBe(1);
        expect(response.body.data.currentEnigma).toBe(2);
        expect(response.body.data.remainingLives).toBe(6);
        expect(session.status).toBe("active");
        expect(response.body.data.explanation).toBe("EXPLICACION_SECRETA");
        expect(response.body.data).not.toHaveProperty("completionMessage");
    });

    it("al terminar un expediente avanza al primer enigma del siguiente", async () => {
        const session = createSessionDocument({ currentFile: 1, currentEnigma: 3 });
        vi.mocked(getSessionById).mockResolvedValue(session);
        vi.mocked(getCaseWithAnswersById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(200);
        expect(response.body.data.currentFile).toBe(2);
        expect(response.body.data.currentEnigma).toBe(1);
    });

    it("al finalizar el primer intento concede tantos puntos como vidas quedan", async () => {
        const session = createSessionDocument({ currentFile: 3, currentEnigma: 3, remainingLives: 4 });
        vi.mocked(getSessionById).mockResolvedValue(session);
        vi.mocked(getCaseWithAnswersById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(200);
        expect(response.body.data.correct).toBe(true);
        expect(response.body.data.status).toBe("completed");
        expect(response.body.data.pointsEarned).toBe(4);
        expect(response.body.data.explanation).toBe("EXPLICACION_SECRETA");
        expect(response.body.data.completionMessage).toBe("Enhorabuena");
        expect(session.finishedAt).toBeInstanceOf(Date);
        expect(saveSession).toHaveBeenCalledOnce();
    });

    it("al finalizar un reintento no concede puntos", async () => {
        const session = createSessionDocument({ attempt: 2, currentFile: 3, currentEnigma: 3, remainingLives: 6 });
        vi.mocked(getSessionById).mockResolvedValue(session);
        vi.mocked(getCaseWithAnswersById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .post(`/api/sessions/${SESSION_ID}/answer`)
            .set("Cookie", `token=${createToken()}`)
            .send({ answer: "clave_secreta" });

        expect(response.status).toBe(200);
        expect(response.body.data.status).toBe("completed");
        expect(response.body.data.pointsEarned).toBe(0);
        expect(session.pointsEarned).toBe(0);
    });
});
