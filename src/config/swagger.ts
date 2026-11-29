import swaggerJsdoc from "swagger-jsdoc";
import swaggerUi from "swagger-ui-express";
import path from "node:path";

// La documentación está en archivos YAML independientes de los controladores.
// swagger-jsdoc los reúne en un único documento OpenAPI.
export const swaggerSpec = swaggerJsdoc({
    definition: {
        openapi: "3.0.3",
        info: {
            title: "BLACKBOX",
            version: "1.0.0",
            description: "API REST del juego BLACKBOX. Casos secuenciales, partidas, ranking y administración. Las soluciones solo se incluyen en las operaciones administrativas."
        },
        servers: [
            // Ruta relativa: funciona con localhost y con el puerto publicado por Docker.
            { url: "/", description: "Servidor actual" }
        ],
        tags: [
            { name: "General", description: "Estado de la API" },
            { name: "Autenticación", description: "Registro, login, perfil y logout" },
            { name: "Casos", description: "Fichas públicas sin soluciones" },
            { name: "Partidas", description: "Progreso del juego y respuestas" },
            { name: "Ranking", description: "Clasificación pública" },
            { name: "Administración", description: "Operaciones exclusivas de administradores" }
        ],
        // Dos alternativas válidas: cookie HttpOnly O token Bearer.
        security: [{ cookieAuth: [] }, { bearerAuth: [] }]
    },
    // Se resuelven desde la raíz del proyecto (donde se ejecuta npm run dev/start).
    apis: [path.join(process.cwd(), "src", "docs", "*.yaml")]
});

export { swaggerUi };
