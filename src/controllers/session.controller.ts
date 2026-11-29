import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { getSessionById, getActiveSession, getLastSession, getCompletedSession, createSession } from "../repositories/session.repository.ts";
import { HttpError } from "../utils/HttpError.ts";
import { getCaseById, getCaseByOrder } from "../repositories/case.repository.ts";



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
};


//datos que esperamos recibir para iniciar una partida.
interface StartSessionBody {
    caseId?: unknown;
}

/**
 * Inicia una nueva partida para un usuario en un caso
 * POST /api/sessions
 */
export const startSession: RequestHandler<unknown, unknown, StartSessionBody> = async (req,res) => {

    //comprobamos que el usuario haya iniciado sesión
    if(!req.user){
        throw new HttpError(401, "No has iniciado sesión");
    }

    const { caseId } = req.body;

    if(!caseId || typeof caseId !== "string" || !mongoose.isObjectIdOrHexString(caseId)){
        throw new HttpError(400, "El identificador del caso no es válido");
    }

    const caseData = await getCaseById(caseId);

    if(!caseData){
        throw new HttpError(404, "Caso no encontrado");
    }

    //comprobamos si el usuario ya tiene una partida activa en ese caso
    const activeSession = await getActiveSession(req.user.userId, caseId); //req..user.userId tiene el identificador del usuario que viene del jwt

    if(activeSession){
        throw new HttpError(400, "Ya tienes una partida activa en este caso");
    }

    //El primer caso siempre está desbloqueado.
    //Para los demás, comprobamos que haya completado el anterior.
    if (caseData.order > 1) {

        const previousCase = await getCaseByOrder(caseData.order - 1); //Buscamos el caso que va justo antes.

        if (!previousCase) {
            throw new HttpError(403, "El caso anterior no está disponible");
        }

        const completedSession = await getCompletedSession( req.user.userId, previousCase._id.toString()); //Comprobamos si el usuario ha completado ese caso.

        if (!completedSession) {
            throw new HttpError(403, "Debes completar el caso anterior");
        }
    }

    const lastSession = await getLastSession(req.user.userId, caseId); //Buscamos el último intento del usuario en este caso

    
    let attempt;

    if (lastSession) {  // Si nunca ha jugado, empezará en el intento 1. Si ya ha jugado, sumamos uno al último intento.
        attempt = lastSession.attempt + 1;
    } else {
        attempt = 1;
    }

    const session = await createSession(req.user.userId, caseId, attempt); //creamos la partida con los valores por defecto del modelo.

    res.status(201).json({ data: session });


};