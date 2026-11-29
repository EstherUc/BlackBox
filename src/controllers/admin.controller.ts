
import type { RequestHandler } from "express";
import { getAllSessions } from "../repositories/session.repository.ts";

/**
 * Obtiene todas las partidas de los jugadores.
 * GET /api/admin/sessions
 * Solo pueden acceder los usuarios con role admin.
 */
export const listAllSessions: RequestHandler = async (_req, res) => {

    const sessions = await getAllSessions(); 
    res.status(200).json({ data: sessions });
};
