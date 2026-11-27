# paso-a-paso-server

Servidor NestJS de Paso a Paso. Su función principal es el **asistente que
conversa antes de pausar el bloqueo** (módulo `src/pause-chat`), especificado
en el repositorio de la app: `docs/features/agent/SPEC.md`, `PLAN.md` y
`TASKS.md`.

## Asistente antes de pausar (`/pause-chat`)

- **Sin cuentas.** Cada petición trae el id aleatorio de la instalación, que
  genera el teléfono. Las rutas no usan `AuthGuard`.
- **Modelo:** `claude-opus-5-5`, con salida estructurada (`reply`, `urgent`,
  `suggestion`), effort `low` y `fallbacks: "default"`.
- **Qué guarda:** mensajes y resultado de cada conversación, en Supabase. El
  contexto (pasos, minutos, apps, horario) se usa para responder y no se
  guarda.
- **Límites:**
  - 3 mensajes de la persona por conversación;
  - 500 caracteres por mensaje;
  - 20 turnos por hora y por instalación;
  - 120 turnos por hora y por IP (guardada como hash).

| Ruta | Cuerpo | Respuesta |
| --- | --- | --- |
| `POST /pause-chat/turn` | `{ installationId, conversationId, origin, text, context }` | `200 { messageId, reply, urgent, suggestion }`, `400`, `404`, `409` (conversación cerrada), `429`, `503` (agente no disponible) |
| `POST /pause-chat/outcome` | `{ installationId, conversationId, outcome }` | `204` o `404` |
| `POST /pause-chat/report` | `{ installationId, messageId }` | `204` o `404` |
| `DELETE /pause-chat/conversations` | `{ installationId }` | `200 { deleted }` |

`context` lleva exactamente `balanceMinutes`, `stepsToday`,
`stepsForNextMinutes`, `blockedApps` y `schedule`. Cualquier otra clave se
rechaza con 400.

## Puesta en marcha

1. `npm install`.
2. Copia `.env.example` a `.env` y completa:
   - `ANTHROPIC_API_KEY`;
   - `SUPABASE_URL`;
   - `SUPABASE_SERVICE_ROLE_KEY`, obligatoria, porque las tablas del
     asistente no se exponen a `anon` ni a `authenticated`.
3. Aplica las migraciones de `supabase/migrations/`. Para el asistente basta
   con `20261126120000_create_pause_chat.sql`, con `supabase db push` o desde
   el SQL Editor.
4. `npm run start:dev`, que escucha en `PORT`, 3000 por defecto.

Para probarlo con la app en modo debug, conecta el teléfono o el emulador y
ejecuta `adb reverse tcp:3000 tcp:3000`. La app llama a
`http://localhost:3000/pause-chat/*`.

Prueba rápida con curl:

```bash
curl -X POST http://localhost:3000/pause-chat/turn \
  -H 'content-type: application/json' \
  -d '{"installationId":"0f8fad5b-d9cb-469f-a165-70867728950e","conversationId":"16fd2706-8baf-433b-82eb-8c7fada847da","origin":"home","text":"Quiero ver Instagram","context":{"balanceMinutes":5,"stepsToday":3000,"stepsForNextMinutes":120,"blockedApps":["Instagram"],"schedule":"Todos los días"}}'
```

## Comprobaciones

```bash
npx jest                          # tests unitarios y de rutas
npx tsc --noEmit -p tsconfig.json
npx eslint "src/pause-chat/**/*.ts"
npx nest build
```

## Historial

Las versiones anteriores tenían cuentas (`auth`), subida de actividad
(`activity`), chat libre (`streaming`) y un agente de intervención (`agent`).
Se quitaron porque la app ya no tiene cuentas (commit `0f77abb` de
paso-a-paso) y porque la spec del asistente excluye otros usos del chat. Sus
migraciones (`user_activity`, `intervention_logs`) quedan como historial de la
base. Si esas tablas ya existen en tu proyecto de Supabase, puedes borrarlas a
mano cuando ya no necesites los datos.
