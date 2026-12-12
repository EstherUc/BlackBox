import { CaseModel, type ICase } from "../models/case.model.ts";


//CONSULTAS A MongoDB (mediante Mongoose) de los casos

//Propiedades de los casos que mostraremos publicamente (para consultar el caso)
const PUBLIC_CASE_FIELDS = "_id code order title description image";


/**
 * Obtiene todos los casos para mostrarlos en el listado.
 * Recupera únicamente los campos públicos y los ordena.
 */
export const getAllCases = async () => {
    return CaseModel.find().select(PUBLIC_CASE_FIELDS).sort({ order: 1 });
};


/**
 * Busca un caso por su _id de MongoDB.
 * Devuelve únicamente los campos públicos
 */
export const getCaseById = async (id: string) => {
    return CaseModel.findById(id).select(PUBLIC_CASE_FIELDS);
};


/**
 * Busca un caso por su orden.
 * Sirve para comprobar si el jugador ha completado el caso anterior.
 */
export const getCaseByOrder = async (order: number) => {
    return CaseModel.findOne({ order }).select(PUBLIC_CASE_FIELDS);
};


/**
 * obtiene los datos necesarios para jugar un caso
 * NO recuperamos las repuestas ni las explicaciones de los enigmas, solo los datos necesarios para jugar
 */
export const getCaseForGameById = async (caseId: string) => {
    return CaseModel.findById(caseId).select(["title",
                                            "image",
                                            "files.order",
                                            "files.title",
                                            "files.intro",
                                            "files.image",
                                            "files.enigmas.order",
                                            "files.enigmas.code",
                                            "files.enigmas.title",
                                            "files.enigmas.question",
                                            "files.enigmas.content",
                                            "files.enigmas.image"
    ].join(" ")); //join(" ") convierte el array en un string con los elementos separados por un espacio, que es lo que espera Mongoose

};


/**
 * Obtiene un caso con las respuestas de sus enigmas
 * Solo se utiliza dentro del servidor para comprobar si la respuesta del jugador es correcta
 * NUNCA devolvemos las respuestas al usuario
 */
export const getCaseWithAnswersById = async (caseId: string) => {
    return CaseModel.findById(caseId).select("+files.enigmas.answer +files.enigmas.explanation"); //el + por delante es porque esos campos en el modelo están marcados como select: false y así los incluimos en la consulta
};


////// ADMIN /////


/**
 * Crea un caso nuevo con sus expedientes y enigmas.
 */
export const createCase = async (data: ICase) => {
    return CaseModel.create(data);
};


/**
 * Modifica los datos de un caso existente.
 */
export const updateCase = async ( id: string, data: Partial<ICase>) => { //Partial<ICase> permite modificar solo algunos campos del caso
    //new: true hace que Mongoose devuelva el documento actualizado, no el anterior y runValidators: true activa las validaciones del esquema durante la actualización
    return CaseModel.findByIdAndUpdate( id, { $set: data }, { new: true, runValidators: true }).select("+files.enigmas.answer +files.enigmas.explanation");
};


/**
 * Elimina un caso por su identificador.
 */
export const deleteCase = async (id: string) => {
    return CaseModel.findByIdAndDelete(id).select("+files.enigmas.answer +files.enigmas.explanation");
};


/**
 * Busca el último caso según su orden.
 * Sirve para añadir casos nuevos y evitar borrar casos intermedios.
 */
export const getLastCase = async () => {
    return CaseModel.findOne().sort({ order: -1 }).select("_id order");
};

