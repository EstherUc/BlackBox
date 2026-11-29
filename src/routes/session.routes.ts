import { Router } from "express";
import { getSession, startSession, getCurrentEnigma } from "../controllers/session.controller.ts";
import { isAuthenticated } from "../middlewares/auth.middleware.ts";


//todas las rutas relacionadas las partidas (sessions) agrupadas
const sessionRouter = Router();

sessionRouter.get("/:id", isAuthenticated, getSession); //solo un usuario autenticado puede consultar el estado de su partida
sessionRouter.post("/", isAuthenticated, startSession); //solo un usuario autenticado puede iniciar una partida
sessionRouter.get("/:id/enigma", isAuthenticated, getCurrentEnigma); //solo un usuario autenticado puede consultar el enigma actual de su partida


export default sessionRouter;

