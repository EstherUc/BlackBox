import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { getSessionById } from "../repositories/session.repository.ts";
import { HttpError } from "../utils/HttpError.ts";


/**
 * Consulta el estado de una partida
 * Solo puede verla el usuario al que pertenece
 * GET /api/sessions/:id
 */
export const getSession: RequestHandler<{id: string}> = async (req,res) => {

    //comprobamos que el usuario haya iniciado sesión
    if(!req.user){
        throw new HttpError(401, "No has iniciado sesión");
    }

    const id = req.params.id; 

    if(!id || !mongoose.isObjectIdOrHexString(id)){ //comprobamos que el id tenga el formato correcto
        throw new HttpError(400, "El identificador de la partida no es válido");
    }

    const session = await getSessionById(id);

    if(!session || session.userId.toString() !== req.user.userId){ //si no existe o pertenece a otro usuario, no se puede consultar
        throw new HttpError(404, "Partida no encontrada");
    }

    res.status(200).json({data: session});
}