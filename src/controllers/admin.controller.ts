
import type { RequestHandler } from "express";
import { getAllSessions } from "../repositories/session.repository.ts";
import mongoose from "mongoose";
import type { ICase } from "../models/case.model.ts";
import { HttpError } from "../utils/HttpError.ts";
import { createCase, updateCase, deleteCase, getCaseById, getLastCase } from "../repositories/case.repository.ts";
import { hasSessionsForCase } from "../repositories/session.repository.ts";


/**
 * Comprueba que un caso tenga 3 expedientes
 * y que cada expediente tenga 3 enigmas ordenados.
 */
const hasValidStructure = (files: unknown): boolean => {
    return Array.isArray(files) &&  //que sea un array
            files.length === 3 &&  //con 3 expedientes
            files.every((file, fileIndex) =>  //que todos los expedientes cumplan las condiciones (every())
                file?.order === fileIndex + 1 &&  //sumamos uno para los indices sean 1,2 y 3 (y no 0, 1 y 2)
                Array.isArray(file.enigmas) &&   //que esten los enigmas dentro de un array
                file.enigmas.length === 3 &&   //que haya 3 enigmas en cada expediente
                file.enigmas.every((enigma: ICase["files"][number]["enigmas"][number], enigmaIndex: number) => //que todos los enigmas estén ordenados
                    enigma?.order === enigmaIndex + 1  //el orden de cada enigma sean 1,2 y 3
                )
            );
};


/**
 * Obtiene todas las partidas de los jugadores.
 * GET /api/admin/sessions
 * Solo pueden acceder los usuarios con role admin.
 */
export const listAllSessions: RequestHandler = async (_req, res) => {

    const sessions = await getAllSessions(); 
    res.status(200).json({ data: sessions });
};


/**
 * CREA UN CASO completo con sus expedientes y enigmas.
 * POST /api/admin/cases
 */
export const createAdminCase: RequestHandler<{}, unknown, ICase> = async (req, res) => {

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new HttpError(400, "Debes enviar los datos del caso");
    }

    //El nuevo caso debe ir después del último existente.
    const lastCase = await getLastCase();
    
    let expectedOrder = 1; // Si todavía no hay casos, el primero tendrá orden 1
   
    if (lastCase) { // Si ya hay casos, el nuevo irá después del último
        expectedOrder = lastCase.order + 1;
    }

    if (req.body.order !== expectedOrder) {
        throw new HttpError(400, `El nuevo caso debe tener el orden ${expectedOrder}`);
    }

    if (!hasValidStructure(req.body.files)) {
        throw new HttpError(400, "El caso debe tener 3 expedientes con 3 enigmas ordenados cada uno");
    }

    if (req.body.image !== undefined && (typeof req.body.image !== "string" || req.body.image.trim() === "")) { //comprobamos la ruta de la imagen si se ha enviado.
        throw new HttpError(400, "La ruta de la imagen debe ser una cadena no vacía");
    }

    //Construimos los datos que permitimos guardar.
    const caseData: ICase = {
        code: req.body.code,
        order: req.body.order,
        title: req.body.title,
        description: req.body.description,
        completionMessage: req.body.completionMessage,
        image: req.body.image,
        files: req.body.files
    };

    //Mongoose validará también los campos obligatorios.
    const newCase = await createCase(caseData);

    res.status(201).json({ data: newCase });
};



/**
 * MODIFICA un caso existente.
 * PATCH /api/admin/cases/:id
 */
export const updateAdminCase: RequestHandler< { id: string }, unknown, Partial<ICase> > = async (req, res) => {

    const id = req.params.id;

    if (!id || !mongoose.isObjectIdOrHexString(id)) {
        throw new HttpError(400, "El identificador del caso no es válido");
    }

    const caseData = await getCaseById(id);

    if (!caseData) {
        throw new HttpError(404, "Caso no encontrado");
    }

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new HttpError(400, "Debes enviar los datos que quieres modificar");
    }

    //No se puede cambiar el orden de desbloqueo.
    if ("order" in req.body) {
        throw new HttpError(400, "No se puede modificar el orden de un caso");
    }

    const { code, title, description, completionMessage, image, files } = req.body;

    //comprobamos los textos y la ruta de la imagen que se quieren modificar
    const texts = [code, title, description, completionMessage, image];

    //some devuelve true si al menos uno de los valores cumple la condición
    if (texts.some(value =>  value !== undefined && (typeof value !== "string" || value.trim() === ""))) {  //si es undefined es que no hemos enviado ese campo y si lo hemos enviado debe ser un string y no estar vacio
        throw new HttpError(400, "Los textos deben ser cadenas no vacías");
    }

    if (files !== undefined && !hasValidStructure(files)) {
        throw new HttpError(400, "Los expedientes y enigmas deben estar completos y ordenados");
    }

    // Si hay partidas asociadas, no modificamos el código ni los enigmas.
    if (code !== undefined || files !== undefined) {
        const hasSessions = await hasSessionsForCase(id);

        if (hasSessions) {
            throw new HttpError(409, "No puedes modificar la estructura de un caso con partidas");
        }
    }

    const changes: Partial<ICase> = {};

    if (code !== undefined) changes.code = code;
    if (title !== undefined) changes.title = title;
    if (description !== undefined) changes.description = description;
    if (completionMessage !== undefined) changes.completionMessage = completionMessage;
    if (image !== undefined) changes.image = image;
    if (files !== undefined) changes.files = files;

    if (Object.keys(changes).length === 0) {
        throw new HttpError(400, "No has enviado ningún campo para modificar");
    }

    const updatedCase = await updateCase(id, changes);

    res.status(200).json({ data: updatedCase });
};



/**
 * ELIMINA el último caso siempre que no tenga partidas.
 * DELETE /api/admin/cases/:id
 */
export const deleteAdminCase: RequestHandler<{ id: string }> = async (req, res) => {

    const id = req.params.id;

    if (!id || !mongoose.isObjectIdOrHexString(id)) {
        throw new HttpError(400, "El identificador del caso no es válido");
    }

    const caseData = await getCaseById(id);

    if (!caseData) {
        throw new HttpError(404, "Caso no encontrado");
    }

    //No se puede borrar un caso que tenga partidas asociadas.
    const hasSessions = await hasSessionsForCase(id);

    if (hasSessions) {
        throw new HttpError(409, "No puedes eliminar un caso que tiene partidas");
    }

    //solo se puede eliminar el último caso de la secuencia.
    const lastCase = await getLastCase();

    if (!lastCase || caseData.order !== lastCase.order) {
        throw new HttpError(409, "Solo puedes eliminar el último caso");
    }

    const deletedCase = await deleteCase(id);

    res.status(200).json({ data: deletedCase });
};



