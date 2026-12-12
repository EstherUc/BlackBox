import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";

import router from "../src/routes/router.ts";
import { notFound, errorHandler } from "../src/middlewares/error.middleware.ts";
import { env } from "../src/config/env.ts";
import { CaseModel, type ICase } from "../src/models/case.model.ts";
import { SessionModel } from "../src/models/session.model.ts";
import {
    createCase, updateCase, deleteCase, getCaseById, getLastCase
} from "../src/repositories/case.repository.ts";
import {
    getAllSessions, hasSessionsForCase
} from "../src/repositories/session.repository.ts";

// Simulamos los repositorios: ningún test accede a MongoDB real.
vi.mock("../src/repositories/case.repository.ts", () => ({
    createCase: vi.fn(),
    updateCase: vi.fn(),
    deleteCase: vi.fn(),
    getCaseById: vi.fn(),
    getLastCase: vi.fn()
}));

vi.mock("../src/repositories/session.repository.ts", () => ({
    getAllSessions: vi.fn(),
    hasSessionsForCase: vi.fn()
}));

const CASE_ID = "507f1f77bcf86cd799439013";
const USER_ID = "507f1f77bcf86cd799439011";

// JWT reales para comprobar la protección de las rutas.
function createToken(role: "admin" | "user") {
    return jwt.sign({ userId: USER_ID, username: "laura", role },
        env.JWT_SECRET, { expiresIn: "1h" });
}

// Caso completo con los tres expedientes y sus nueve enigmas.
function createCaseBody(order = 7): ICase {
    return {
        code: `CASE_${String(order).padStart(2, "0")}`,
        order,
        title: "Caso de prueba",
        description: "Descripción de prueba",
        completionMessage: "Caso completado",
        files: Array.from({ length: 3 }, (_, fileIndex) => ({
            order: fileIndex + 1,
            title: `Expediente ${fileIndex + 1}`,
            intro: "Introducción de prueba",
            enigmas: Array.from({ length: 3 }, (_, enigmaIndex) => ({
                order: enigmaIndex + 1,
                code: `C${order}_F${fileIndex + 1}_E${enigmaIndex + 1}`,
                title: "Enigma de prueba",
                question: "¿Cuál es la respuesta?",
                content: "Contenido del enigma",
                answer: "SOLUCION_SECRETA",
                explanation: "EXPLICACION_SECRETA"
            }))
        }))
    };
}

function createCaseDocument(order = 7) {
    return new CaseModel({ _id: new Types.ObjectId(CASE_ID), ...createCaseBody(order) });
}

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", router);
app.use(notFound);
app.use(errorHandler);

beforeEach(() => {
    vi.resetAllMocks();
});

describe("Administración - permisos y consulta de partidas", () => {
    it("devuelve 401 sin iniciar sesión", async () => {
        const response = await request(app).post("/api/admin/cases").send(createCaseBody());

        expect(response.status).toBe(401);
        expect(response.body.error).toBe("No has iniciado sesión");
        expect(createCase).not.toHaveBeenCalled();
    });

    it("devuelve 403 si un jugador intenta crear un caso", async () => {
        const response = await request(app)
            .post("/api/admin/cases")
            .set("Cookie", `token=${createToken("user")}`)
            .send(createCaseBody());

        expect(response.status).toBe(403);
        expect(response.body.error).toBe("Acceso solo para administradores");
        expect(createCase).not.toHaveBeenCalled();
    });

    it("devuelve 200 y todas las partidas a un administrador", async () => {
        const session = new SessionModel({
            userId: new Types.ObjectId(USER_ID),
            caseId: new Types.ObjectId(CASE_ID),
            attempt: 1
        });
        vi.mocked(getAllSessions).mockResolvedValue([session]);

        const response = await request(app)
            .get("/api/admin/sessions")
            .set("Cookie", `token=${createToken("admin")}`);

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].userId).toBe(USER_ID);
        expect(getAllSessions).toHaveBeenCalledOnce();
    });
});

describe("POST /api/admin/cases", () => {
    it("crea un caso completo con el siguiente orden", async () => {
        const body = createCaseBody(7);
        vi.mocked(getLastCase).mockResolvedValue(createCaseDocument(6));
        vi.mocked(createCase).mockResolvedValue(createCaseDocument(7));

        const response = await request(app)
            .post("/api/admin/cases")
            .set("Cookie", `token=${createToken("admin")}`)
            .send(body);

        expect(response.status).toBe(201);
        expect(response.body.data.order).toBe(7);
        expect(response.body.data.files).toHaveLength(3);
        expect(response.body.data.files[0].enigmas).toHaveLength(3);
        expect(response.body.data.files[0].enigmas[0].answer).toBe("SOLUCION_SECRETA");
        expect(createCase).toHaveBeenCalledWith(body);
    });

    it("permite crear un caso con imágenes en los tres niveles", async () => {
        const body = createCaseBody(7);
        body.image = "/images/cases/test.webp";
        body.files[0]!.image = "/images/files/test.webp";
        body.files[0]!.enigmas[0]!.image = "/images/enigmas/test.png";
        vi.mocked(getLastCase).mockResolvedValue(createCaseDocument(6));
        vi.mocked(createCase).mockResolvedValue(new CaseModel(body));
        const response = await request(app).post("/api/admin/cases")
            .set("Cookie", `token=${createToken("admin")}`).send(body);
        expect(response.status).toBe(201);
        expect(createCase).toHaveBeenCalledWith(body);
        expect(response.body.data.image).toBe(body.image);
    });

    it("permite crear el primer caso si la base de datos está vacía", async () => {
        vi.mocked(getLastCase).mockResolvedValue(null);
        vi.mocked(createCase).mockResolvedValue(createCaseDocument(1));

        const response = await request(app)
            .post("/api/admin/cases")
            .set("Cookie", `token=${createToken("admin")}`)
            .send(createCaseBody(1));

        expect(response.status).toBe(201);
        expect(createCase).toHaveBeenCalledOnce();
    });

    it("devuelve 400 si no se envía un cuerpo válido", async () => {
        const response = await request(app)
            .post("/api/admin/cases")
            .set("Cookie", `token=${createToken("admin")}`)
            .send([]);

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Debes enviar los datos del caso");
        expect(createCase).not.toHaveBeenCalled();
    });

    it("devuelve 400 si intenta saltarse el orden", async () => {
        vi.mocked(getLastCase).mockResolvedValue(createCaseDocument(6));

        const response = await request(app)
            .post("/api/admin/cases")
            .set("Cookie", `token=${createToken("admin")}`)
            .send(createCaseBody(8));

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("El nuevo caso debe tener el orden 7");
        expect(createCase).not.toHaveBeenCalled();
    });

    it("devuelve 400 si un expediente no tiene tres enigmas", async () => {
        vi.mocked(getLastCase).mockResolvedValue(createCaseDocument(6));
        const body = createCaseBody(7);
        body.files[0]!.enigmas.pop();

        const response = await request(app)
            .post("/api/admin/cases")
            .set("Cookie", `token=${createToken("admin")}`)
            .send(body);

        expect(response.status).toBe(400);
        expect(response.body.error).toContain("3 expedientes con 3 enigmas");
        expect(createCase).not.toHaveBeenCalled();
    });

    it("convierte en 409 un código duplicado detectado por MongoDB", async () => {
        vi.mocked(getLastCase).mockResolvedValue(createCaseDocument(6));
        vi.mocked(createCase).mockRejectedValue(Object.assign(new Error("Duplicado"), {
            code: 11000,
            keyValue: { code: "CASE_07" }
        }));

        const response = await request(app)
            .post("/api/admin/cases")
            .set("Cookie", `token=${createToken("admin")}`)
            .send(createCaseBody(7));

        expect(response.status).toBe(409);
        expect(response.body.error).toBe("El campo code ya está registrado");
    });
});

describe("PATCH /api/admin/cases/:id", () => {
    it("modifica solo el título y mantiene los demás campos", async () => {
        const originalCase = createCaseDocument();
        vi.mocked(getCaseById).mockResolvedValue(originalCase);
        vi.mocked(updateCase).mockResolvedValue(new CaseModel({
            _id: new Types.ObjectId(CASE_ID),
            ...createCaseBody(),
            title: "Título actualizado"
        }));

        const response = await request(app)
            .patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ title: "Título actualizado" });

        expect(response.status).toBe(200);
        expect(response.body.data.title).toBe("Título actualizado");
        expect(response.body.data.order).toBe(7);
        expect(updateCase).toHaveBeenCalledWith(CASE_ID, { title: "Título actualizado" });
        expect(hasSessionsForCase).not.toHaveBeenCalled();
    });

    it("permite actualizar la portada de un caso", async () => {
        const image = "/images/cases/new.webp";
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());
        vi.mocked(updateCase).mockResolvedValue(new CaseModel({ ...createCaseBody(), image }));
        const response = await request(app).patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`).send({ image });
        expect(response.status).toBe(200);
        expect(updateCase).toHaveBeenCalledWith(CASE_ID, { image });
        expect(response.body.data.image).toBe(image);
    });

    it("devuelve 400 si el identificador es inválido", async () => {
        const response = await request(app)
            .patch("/api/admin/cases/abc123")
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ title: "Otro título" });

        expect(response.status).toBe(400);
        expect(getCaseById).not.toHaveBeenCalled();
    });

    it("devuelve 404 si no existe el caso", async () => {
        vi.mocked(getCaseById).mockResolvedValue(null);

        const response = await request(app)
            .patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ title: "Otro título" });

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Caso no encontrado");
    });

    it("impide modificar el orden de desbloqueo", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ order: 4 });

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("No se puede modificar el orden de un caso");
        expect(updateCase).not.toHaveBeenCalled();
    });

    it("rechaza textos vacíos", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ description: "   " });

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Los textos deben ser cadenas no vacías");
        expect(updateCase).not.toHaveBeenCalled();
    });

    it("rechaza modificaciones sin campos permitidos", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ propiedadInventada: "No se guarda" });

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("No has enviado ningún campo para modificar");
    });

    it("impide cambiar los enigmas cuando hay partidas", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());
        vi.mocked(hasSessionsForCase).mockResolvedValue({ _id: new Types.ObjectId() });

        const response = await request(app)
            .patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ files: createCaseBody().files });

        expect(response.status).toBe(409);
        expect(response.body.error).toBe("No puedes modificar la estructura de un caso con partidas");
        expect(updateCase).not.toHaveBeenCalled();
    });

    it("permite cambiar enigmas si no hay partidas", async () => {
        const files = createCaseBody().files;
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());
        vi.mocked(hasSessionsForCase).mockResolvedValue(null);
        vi.mocked(updateCase).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .patch(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`)
            .send({ files });

        expect(response.status).toBe(200);
        expect(updateCase).toHaveBeenCalledWith(CASE_ID, { files });
    });
});

describe("DELETE /api/admin/cases/:id", () => {
    it("elimina el último caso si no tiene partidas", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());
        vi.mocked(hasSessionsForCase).mockResolvedValue(null);
        vi.mocked(getLastCase).mockResolvedValue(createCaseDocument());
        vi.mocked(deleteCase).mockResolvedValue(createCaseDocument());

        const response = await request(app)
            .delete(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`);

        expect(response.status).toBe(200);
        expect(response.body.data.code).toBe("CASE_07");
        expect(deleteCase).toHaveBeenCalledWith(CASE_ID);
    });

    it("devuelve 400 si el ID no tiene formato válido", async () => {
        const response = await request(app)
            .delete("/api/admin/cases/id-no-valido")
            .set("Cookie", `token=${createToken("admin")}`);

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("El identificador del caso no es válido");
        expect(deleteCase).not.toHaveBeenCalled();
    });

    it("devuelve 404 si el caso no existe", async () => {
        vi.mocked(getCaseById).mockResolvedValue(null);

        const response = await request(app)
            .delete(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`);

        expect(response.status).toBe(404);
        expect(response.body.error).toBe("Caso no encontrado");
        expect(deleteCase).not.toHaveBeenCalled();
    });

    it("impide eliminar un caso que tiene partidas", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument());
        vi.mocked(hasSessionsForCase).mockResolvedValue({ _id: new Types.ObjectId() });

        const response = await request(app)
            .delete(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`);

        expect(response.status).toBe(409);
        expect(response.body.error).toBe("No puedes eliminar un caso que tiene partidas");
        expect(deleteCase).not.toHaveBeenCalled();
    });

    it("impide eliminar un caso intermedio aunque no tenga partidas", async () => {
        vi.mocked(getCaseById).mockResolvedValue(createCaseDocument(4));
        vi.mocked(hasSessionsForCase).mockResolvedValue(null);
        vi.mocked(getLastCase).mockResolvedValue(createCaseDocument(6));

        const response = await request(app)
            .delete(`/api/admin/cases/${CASE_ID}`)
            .set("Cookie", `token=${createToken("admin")}`);

        expect(response.status).toBe(409);
        expect(response.body.error).toBe("Solo puedes eliminar el último caso");
        expect(deleteCase).not.toHaveBeenCalled();
    });
});
