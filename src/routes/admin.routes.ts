
import { Router } from "express";
import { isAuthenticated, isAdmin } from "../middlewares/auth.middleware.ts";
import { listAllSessions } from "../controllers/admin.controller.ts";


//todas las rutas relacionadas con admin
const adminRouter = Router();


adminRouter.get("/sessions", isAuthenticated, isAdmin, listAllSessions);  // GET /api/sessions  - Devuelve el listado de todas las partidas (Solo los administradores pueden consultarlas)



export default adminRouter;
