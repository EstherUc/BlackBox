import { Router } from "express";
import {
    listSessions,
    getSession,
    startSession,
    getCurrentEnigma,
    submitAnswer
} from "../controllers/session.controller.ts";
import { isAuthenticated } from "../middlewares/auth.middleware.ts";


//todas las rutas relacionadas las partidas (sessions) agrupadas
const sessionRouter = Router();

sessionRouter.get("/", isAuthenticated, listSessions); //consultar todas las partidas del usuario autenticado
sessionRouter.get("/:id", isAuthenticated, getSession); //consultar el estado de su partida (solo un usuario autenticado puede )
sessionRouter.post("/", isAuthenticated, startSession); //iniciar una partida (solo un usuario autenticado puede)
sessionRouter.get("/:id/enigma", isAuthenticated, getCurrentEnigma); //consultar el enigma actual de su partida (solo un usuario autenticado puede)
sessionRouter.post("/:id/answer", isAuthenticated, submitAnswer); //enviar una respuesta a un enigma de su partida (solo un usuario autenticado puede)

export default sessionRouter;

