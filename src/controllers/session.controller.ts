import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { 
    getSessionById, 
    getActiveSession, 
    getLastSession, 
    getCompletedSession, 
    createSession, 
    saveSession, 
    getSessionsByUserId 
} from "../repositories/session.repository.ts";
import { HttpError } from "../utils/HttpError.ts";
import { getCaseById, getCaseByOrder, getCaseForGameById, getCaseWithAnswersById } from "../repositories/case.repository.ts";


/**
 * Obtiene todas las partidas del usuario autenticado.
 * Permite consultar su historial y recuperar su progreso.
 * GET /api/sessions
 */
export const listSessions: RequestHandler = async (req, res) => {

    const userId = req.user?.userId;

    if (!userId) {
        throw new HttpError(401, "No autorizado");
    }

    const sessions = await getSessionsByUserId(userId);

    res.status(200).json({ data: sessions });
};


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

    const { caseId } = req.body ?? {}; //si llega una petición sin body evitamos que falle la desestructuración con ?? {} y se responderá con un 400 de validación.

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
        throw new HttpError(409, "Ya tienes una partida activa en este caso");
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


/**
 * Muestra el enigma actual de una partida
 * GET /api/sessions/:id/enigma
 */
export const getCurrentEnigma: RequestHandler<{id: string}> = async (req,res) => {

    if(!req.user){  //comprobamos que el usuario haya iniciado sesión
        throw new HttpError(401, "No has iniciado sesión");
    }

    const id = req.params.id;

    if(!id || !mongoose.isObjectIdOrHexString(id)){ //comprobamos el id de la partida que llega por parámetro
        throw new HttpError(400, "El identificador de la partida no es válido");
    }

    const session = await getSessionById(id);

    if(!session || session.userId.toString() !== req.user.userId){ //si no existe o pertenece a otro usuario, no se puede consultar
        throw new HttpError(404, "Partida no encontrada");
    }

    if (session.status !== "active") { //solo se muestran los enigmas de las partidas activas 
        throw new HttpError(409, "La partida ya ha terminado");
    }

    const caseData = await getCaseForGameById(session.caseId.toString()); //obtenemos los expedientes y enigmas del caso 

    if (!caseData) {
        throw new HttpError(404, "Caso no encontrado");
    }

    const currentFile = caseData.files.find( file => file.order === session.currentFile );  //busacamos el expediente en el que está el jugador

    if (!currentFile) {
        throw new HttpError(500, "No se ha podido cargar el expediente actual");
    }

    const currentEnigma = currentFile.enigmas.find( enigma => enigma.order === session.currentEnigma ); //buscamos el enigma actual dentro de ese expediente 

    if (!currentEnigma) {
        throw new HttpError(500, "No se ha podido cargar el enigma actual");
    }

    res.status(200).json({
        data: {
            sessionId: session._id.toString(),
            remainingLives: session.remainingLives,
            caseTitle: caseData.title,
            caseImage: caseData.image,
            file: {
                order: currentFile.order,
                title: currentFile.title,
                intro: currentFile.intro,
                image: currentFile.image
            },
            enigma: {
                order: currentEnigma.order,
                code: currentEnigma.code,
                title: currentEnigma.title,
                question: currentEnigma.question,
                content: currentEnigma.content,
                image: currentEnigma.image
            }
        }
    });

};


//GESTIONAR LAS RESPUESTAS DE LOS ENIGMAS

//Datos que esperamos recibir cuando el jugador responde un enigma.
interface AnswerBody {
    answer?: unknown;
}

/**
 * Comprueba la respuesta del usuario al enigma actual
 * POST /api/sessions/:id/answer
 */
export const submitAnswer: RequestHandler<{id: string}, unknown, AnswerBody> = async (req,res) => {

    if(!req.user){  //comprobamos que el usuario haya iniciado sesión
        throw new HttpError(401, "No has iniciado sesión");
    }

    const id = req.params.id;
    const { answer } = req.body ?? {}; //si llega una petición sin body evitamos que falle la desestructuración con ?? {} y se responderá con un 400 de validación.

    if(!id || !mongoose.isObjectIdOrHexString(id)){ //comprobamos el id de la partida que llega por parámetro
        throw new HttpError(400, "El identificador de la partida no es válido");
    }

    if(typeof answer !== "string" || answer.trim() === ""){ //comprobamos que la respuesta sea un string no vacío
        throw new HttpError(400, "Debes enviar una respuesta válida");
    }

    const session = await getSessionById(id); //buscamos la partida por su id

    if(!session || session.userId.toString() !== req.user.userId){ //si no existe o pertenece a otro usuario, no se puede consultar
        throw new HttpError(404, "Partida no encontrada");
    }

    if (session.status !== "active") { //solo se pueden responder enigmas de las partidas activas 
        throw new HttpError(409, "La partida ya ha terminado");
    }
    
    const caseData = await getCaseWithAnswersById(session.caseId.toString()); //obtenemos el caso con las respuestas para poder comprobarlas

    if (!caseData) {
        throw new HttpError(404, "Caso no encontrado");
    }

    const currentFile = caseData.files.find( file => file.order === session.currentFile );  //busacamos el expediente actual de la partida. En el que está el usuario

    if (!currentFile) {
        throw new HttpError(500, "No se ha podido cargar el expediente actual");
    }

    const currentEnigma = currentFile.enigmas.find( enigma => enigma.order === session.currentEnigma ); //buscamos el enigma actual dentro de ese expediente. Que es el enigma que está resolviendo el usuario

    if (!currentEnigma) {
        throw new HttpError(500, "No se ha podido cargar el enigma actual");
    }

    //COMPARAR LAS RESPUESTAS Y DESCONTAR VIDAS SI ES NECESARIO

    if(typeof currentEnigma.answer !== "string"){ //comprobamos que la respuesta del enigma sea un string
        throw new HttpError(500, "No se ha podido cargar la respuesta del enigma");
    }

    const normalizeAnswer = (value: string) => value.trim().toLowerCase(); //función para normalizar las respuestas, quitando espacios y pasando a minúsculas

    const playerAnswer = normalizeAnswer(answer);
    const correctAnswer = normalizeAnswer(currentEnigma.answer);

    if(playerAnswer !== correctAnswer){ //si la RESPUESTA es INCORRECTA restamos una vida
        session.remainingLives -= 1;

        if(session.remainingLives === 0){ //si se queda sin vidas la partida se termina
            session.status = "failed";
            session.finishedAt = new Date();
        }
    

        await saveSession(session); //guardamos los cambios en la partida

        res.status(200).json({
            data: {
                correct: false,
                remainingLives: session.remainingLives,
                status: session.status
            }
        });

        return;
    }

    //si la RESPUESTA es CORRECTA: avanzamos en el juego

    if(session.currentEnigma < currentFile.enigmas.length){ //si no es el último enigma del expediente, avanzamos al siguiente enigma
        session.currentEnigma += 1;
    } else if(session.currentFile < caseData.files.length){ //si es el último enigma del expediente, pero no es el último expediente, avanzamos al siguiente expediente
        session.currentFile += 1;
        session.currentEnigma = 1; //el primer enigma del siguiente expediente es el nº 1
    } else { //si es el último enigma del último expediente, el usuario ha completado el caso
        session.status = "completed";
        session.finishedAt = new Date();

        if(session.attempt === 1){ //solo se consigue puntos al completar el primer intento
            session.pointsEarned = session.remainingLives;
        }
    }

    await saveSession(session); //guardamos los cambios en la partida

    res.status(200).json({
        data: {
            correct: true,
            remainingLives: session.remainingLives,
            currentFile: session.currentFile,
            currentEnigma: session.currentEnigma,
            status: session.status,
            pointsEarned: session.pointsEarned,
            explanation: currentEnigma.explanation,
            completionMessage: session.status === "completed"
                ? caseData.completionMessage
                : undefined
        }
    });

};