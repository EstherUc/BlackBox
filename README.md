# BLACKBOX

**BLACKBOX** es una API REST para un juego de investigación y retos. Los jugadores resuelven casos secuenciales con enigmas de distintos tipos: programación, acertijos, códigos, sopas de letras y otras pruebas. Incluye registro e inicio de sesión, partidas, vidas, puntuación, ranking público y gestión de casos para administradores.

Es un **proyecto individual de backend**, desarrollado con **Node.js, TypeScript, Express, MongoDB y Mongoose**. No incluye una interfaz web para jugar: la API puede probarse desde Swagger o Postman.

## Requisitos

- **Docker y Docker Compose** (forma recomendada de ejecutar el proyecto).
- **Node.js 26 y npm**, si quieres ejecutar los tests desde tu equipo en lugar de hacerlo en Docker.
- **MongoDB Compass** es opcional; solo sirve para consultar la base de datos visualmente.

## Instalación y arranque

1. Clona el repositorio y abre una terminal en la carpeta del proyecto.
2. Crea el archivo de variables de entorno:

   ```bash
   cp .env.example .env
   ```

3. Edita `.env`, especialmente `MONGO_PASSWORD` y `JWT_SECRET`, con valores propios.
4. Arranca la API y MongoDB:

   ```bash
   docker compose up -d --build
   ```

   En Ubuntu, si Docker requiere permisos, utiliza `sudo docker compose`.

5. Comprueba que funciona:

   | Recurso | Dirección |
   |---|---|
   | **Swagger / documentación interactiva** | http://localhost:3000/docs |
   | Estado de la API | http://localhost:3000/api/health |
   | Casos públicos | http://localhost:3000/api/cases |
   | Ranking | http://localhost:3000/api/ranking |

Para detener los contenedores sin borrar los datos:

```bash
docker compose down
```

> **Importante:** no utilices `docker compose down -v` para detener el proyecto normalmente: esa opción elimina también los datos guardados en el volumen de MongoDB.

## Variables de entorno y MongoDB

El archivo **`.env.example`** contiene las variables necesarias y sus valores de ejemplo: puerto de la API (`APP_PORT`), origen de CORS (`FRONTEND_URL`), conexión a MongoDB (`MONGO_HOST`, `MONGO_PORT`, `MONGO_USER`, `MONGO_PASSWORD`, `MONGO_DB`, `MONGO_AUTH_SOURCE`) y clave JWT (`JWT_SECRET`).

Dentro de Docker Compose, `MONGO_HOST=mongo` porque es el nombre del servicio de base de datos. **El archivo `.env` contiene información privada: no debe subirse a Git ni compartirse.**

MongoDB utiliza las colecciones `users`, `cases` y `sessions`. Si deseas inspeccionarlas con **MongoDB Compass**, puedes conectarte a `localhost:27017` con el usuario y la contraseña definidos en `.env` (autenticación en `admin`).

## Datos iniciales y cuentas de demostración

Al iniciar MongoDB **por primera vez con un volumen vacío**, se ejecutan los scripts de `database/scripts/`, que cargan:

- **6 casos**, con 3 expedientes y 3 enigmas por expediente (**54 enigmas**).
- **17 usuarios ficticios** y **59 partidas de demostración**.

Los datos se conservan al reiniciar los contenedores; los scripts iniciales no vuelven a ejecutarse sobre una base de datos ya creada.

| Rol | Correo | Contraseña de demostración |
|---|---|---|
| Jugador | `ana@blackbox.example` | `Blackbox2026!` |
| Administrador | `rocio@blackbox.example` | `AdminBlackbox2026!` |

Estas cuentas son únicamente para probar el proyecto en un entorno de desarrollo.

## Cómo empezar a jugar

1. Abre **Swagger** en http://localhost:3000/docs y utiliza `POST /api/auth/login` con una cuenta de demostración. El navegador conservará la cookie de autenticación.
2. Consulta `GET /api/cases` para obtener el identificador de un caso.
3. Inicia una partida con `POST /api/sessions`, enviando `{ "caseId": "ID_DEL_CASO" }`.
4. Consulta `GET /api/sessions/{id}/enigma` y responde mediante `POST /api/sessions/{id}/answer`.

Cada partida empieza con **6 vidas**. Las respuestas incorrectas restan una vida y los casos se desbloquean por orden. **Solo el primer intento completado de cada caso puede sumar puntos**; los reintentos permiten avanzar, pero no puntúan. El ranking se consulta en `GET /api/ranking`.

Swagger contiene la descripción de **todos los endpoints**, los cuerpos de petición y las posibles respuestas de error. Las soluciones de los enigmas no se muestran en las rutas públicas.

## Postman

La colección está incluida en **`Postman/BlackBox.postman_collection.json`**. Impórtala en Postman y configura la variable `baseUrl` con `http://localhost:3000/api`.

## Tests y compilación

Con Node.js y npm instalados en el equipo:

```bash
npm ci
npm test
npm run type-check
npm run build
```

También puedes ejecutar los tests sin instalar Node.js en el equipo, con los contenedores arrancados:

```bash
docker compose exec app npm test
```

El proyecto cuenta con **203 tests automatizados**, utilizando Vitest y Supertest.

## Estructura del proyecto

```text
BLACKBOX/
├── database/scripts/  # Datos iniciales de MongoDB
├── Postman/            # Colección de peticiones
├── src/
│   ├── config/        # Entorno, conexión y Swagger
│   ├── models/        # Modelos Mongoose
│   ├── repositories/  # Consultas a la base de datos
│   ├── controllers/   # Lógica de la API y del juego
│   ├── routes/        # Rutas HTTP
│   ├── middlewares/   # Autenticación y errores
│   └── docs/          # Documentación OpenAPI en YAML
├── test/              # Tests automatizados
├── docker-compose.yml
├── Dockerfile
├── .env.example
└── README.md
```
