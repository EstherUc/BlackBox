import { SessionModel, type ISession } from "../models/session.model.ts";
import type { HydratedDocument } from "mongoose"; //HydratedDocument representa el documento real de MongoDB



//CONSULTAS A MongoDB (mediante Mongoose) de las partidas


/**
 * Busca si un usuario ya tiene una partida activa en un caso
 * Devuelve la sesión si existe o null si no la encuentra
 */
export const getActiveSession = async (userId: string, caseId: string) => { //son tipo string porque el usuario vendrá del jwt y el caso de la petición
    return SessionModel.findOne({ userId, caseId, status: "active" }); //mongoose convierte esos strings a ObjectId al consultar
};


/**
 * Busca el último intento de un usuario en un caso
 * Ordena los intentos de mayor a menor para obtener la última sesión
 */
export const getLastSession = async (userId: string, caseId: string) => {
    return SessionModel.findOne({ userId, caseId }).sort({ attempt: -1 });
};


/**
 * Crea una nueva partida para un usuario y un caso
 * El nº de intento se recibe ya calculado
 */
export const createSession = async (userId: string, caseId: string, attempt: number) => {
    return SessionModel.create({ userId, caseId, attempt }); //el resto de propiedades no hacen falta porque se crean con valores por defecto (en el model)
};


/**
 * Busca una partida por su identificador
 * Dvuelve la sesión si existe o null si no la encuentra
 */
export const getSessionById = async (sessionId: string) => {
    return SessionModel.findById(sessionId);
};


/**
 * Guarda los cambios de una partida existente
 * Mongoose comprueba las validadiones del modelo antes de guardar
 */
export const saveSession = async ( session: HydratedDocument<ISession>) => {
    return session.save(); //save ejecutará antes de guardar el pre("validate") que hay en el modelo. Antes de guardar, valida
};

/**
 * buscar una partida completada de un usuario en un caso
 * No importa el intento, solo que esté completada
 * Devuelve la sesión si existe o null si no la encuentra
 */
export const getCompletedSession = async (userId: string, caseId: string) => {
    return SessionModel.findOne({ userId, caseId, status: "completed" });
};


/**
 * Obtiene todas las partidas de un usuario.
 * Permite recuperar su progreso y el historial de investigaciones.
 * Las partidas se ordenan de la más reciente a la más antigua.
 */
export const getSessionsByUserId = async (userId: string) => {
    return SessionModel.find({ userId }).sort({ createdAt: -1 });
};


/**
 * Obtiene todas las partidas ordenadas de la más reciente a la más antigua.
 * Es para la administración de BLACKBOX.
 */
export const getAllSessions = async () => {
    return SessionModel.find().sort({ createdAt: -1 });
};


//// PARA el ADMIN /////

/**
 * Comprueba si existe alguna partida asociada a un caso.
 * Evita borrar casos que ya tienen historial de jugadores.
 */
export const hasSessionsForCase = async (caseId: string) => {
    return SessionModel.exists({ caseId }); //si existe devuelve el _id y si no exite un null
};

