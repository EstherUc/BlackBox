
import { SessionModel } from "../models/session.model.ts";
import { UserModel } from "../models/user.model.ts";


//datos que se mostrará de cada jugador en el ranking.
interface RankingPlayer {
    username: string;
    totalPoints: number;
    completedCases: number;
}



/**
 * Obtiene el ranking de jugadores ordenado por puntuación
 * Solo cuentan los casos completados en el primer intento
 */
export const getRanking = async () => {

    const ranking = await SessionModel.aggregate<RankingPlayer>([ //con agregate se procesa los datos dentro de mongoDB pasando los documentos por varias etapas

        //Seleccionamos únicamente los primeros intentos completados - (match es como un filtro)
        {
            $match: {
                attempt: 1,
                status: "completed"
            }
        },

        //Agrupamos las partidas por usuario y sumamos sus puntos
        {
            $group: {
                _id: "$userId",
                totalPoints: { $sum: "$pointsEarned" },
                completedCases: { $sum: 1 }
            }
        },

        //Buscamos el usuario al que pertenece cada puntuación - (lookup relaciona las partidas con los usuarios)
        {
            $lookup: {
                from: UserModel.collection.name,
                localField: "_id",
                foreignField: "_id",
                as: "player"
            }
        },

        //Convertimos el array player en un objeto.
        {
            $unwind: "$player"
        },

        //Excluimos a los administradores del ranking.
        {
            $match: {
                "player.role": "user"
            }
        },

        //Elegimos los datos públicos que queremos devolver - (project evita mostrar los demás datos)
        {
            $project: {
                _id: 0,
                username: "$player.username",
                totalPoints: 1,
                completedCases: 1
            }
        },

        //Ordenamos de mayor a menor puntuación.
        {
            $sort: {
                totalPoints: -1,
                completedCases: -1,
                username: 1
            }
        }
    ]);

    //Añadimos la posición de cada jugador: 1, 2, 3...
    return ranking.map((player, index) => ({ position: index + 1, ...player }));
};
