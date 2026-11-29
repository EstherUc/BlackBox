
import { Router } from "express";
import { listRanking } from "../controllers/ranking.controller.ts";


//todas las rutas relacionadas con el ranking
const rankingRouter = Router();



rankingRouter.get("/", listRanking); //Devuelve el ranking público de jugadores -



export default rankingRouter;
