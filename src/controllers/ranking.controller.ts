
import type { RequestHandler } from "express";
import { getRanking } from "../repositories/ranking.repository.ts";



/**
 * Devuelve el ranking de jugadores (con los datos públicos)
 * ordenado por la puntuación obtenida
 */
export const listRanking: RequestHandler = async (_req, res) => {

    const ranking = await getRanking(); //Obtenemos el ranking calculado por el repositorio mediante una agregación de mongo
    res.status(200).json({ data: ranking });
};
