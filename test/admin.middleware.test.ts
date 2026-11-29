import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";

import { isAdmin } from "../src/middlewares/auth.middleware.ts";
import { HttpError } from "../src/utils/HttpError.ts";

// Probamos el middleware directamente, sin HTTP ni MongoDB.
function createRequest(role?: "user" | "admin"): Request {
    const user = role ? {
        userId: "507f1f77bcf86cd799439011",
        username: "laura",
        role
    } : undefined;

    return { user } as Request;
}

describe("Middleware isAdmin", () => {
    it("rechaza con 401 si no hay usuario autenticado", () => {
        const next = vi.fn();

        expect(() => isAdmin(createRequest(), {} as Response, next))
            .toThrow(new HttpError(401, "No has iniciado sesión"));
        expect(next).not.toHaveBeenCalled();
    });

    it("rechaza con 403 si el usuario tiene rol user", () => {
        const next = vi.fn();

        expect(() => isAdmin(createRequest("user"), {} as Response, next))
            .toThrow(new HttpError(403, "Acceso solo para administradores"));
        expect(next).not.toHaveBeenCalled();
    });

    it("permite continuar cuando el usuario tiene rol admin", () => {
        const next: NextFunction = vi.fn();

        isAdmin(createRequest("admin"), {} as Response, next);

        expect(next).toHaveBeenCalledOnce();
        expect(next).toHaveBeenCalledWith();
    });
});
