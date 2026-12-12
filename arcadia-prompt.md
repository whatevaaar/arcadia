# PROMPT — Construir "Arcadia" (v1)

## Metadatos del proyecto
- **Proyecto:** Arcadia
- **Dueño / GitHub:** `whatevaaar`
- **Repositorio:** `github.com/whatevaaar/arcadia` — **público**
- **Licencia:** **copyleft** — AGPL-3.0-or-later (recomendada para una app web); GPL-3.0 aceptable. Añadir archivo `LICENSE` y la cabecera/aviso correspondiente.

## Qué es
Un **generador dinámico de historias** en el navegador. Una colección de seres con ciclo biológico (crecer, alimentarse, reproducirse, morir) de los que **emergen** relaciones, clanes, naciones, asentamientos que crecen a ciudades, ideologías, sectarismo y conflictos — por recursos o por creencias. El usuario es un **observador** (terrario, estilo *Plaything*). **Cada refresh = un mundo nuevo** (semilla). **60fps.** Todo **procedural y determinista** (sin LLM, sin backend). **Boutique:** cientos de seres, **todos** simulados a fondo y con nombre — puedes seguir a cualquiera.

## Principio rector (no negociable)
Esto es **un generador de historias que usa una simulación como fuente de eventos**, no una simulación que además narra. ~60% del esfuerzo vive en el **Director** y la **crónica**. Si alguna vez chocan fidelidad de simulación y legibilidad narrativa, **gana la narrativa.**

## Leyes de arquitectura (invariantes)
1. **El individuo es el único agente.** Clanes, naciones, ciudades, ideologías y sectas son **vistas derivadas** recomputadas desde los individuos — nunca agentes independientes. Esto mantiene micro y macro siempre coherentes.
2. **Determinismo total desde la semilla.** Toda aleatoriedad pasa por un PRNG sembrado e inyectado. **Prohibido `Math.random()` / `Date.now()` en código de simulación** (regla de lint que falla el build). Misma seed → mismo mundo, bit a bit, en cualquier máquina. (Render/UI puede usar reloj real solo para interpolar, nunca para el estado del sim.)
3. **Separación sim/render.** El estado de simulación es data pura, sin referencias a DOM/Canvas. El render **lee** el estado. Habilita tests y mover el sim a un Web Worker después.
4. **Timestep fijo** para el sim (patrón acumulador); render variable con interpolación. El control de velocidad multiplica ticks de sim por frame.
5. **ECS / datos sobre tipos.** Especies y conductas como datos y sistemas, no hardcode — para añadir **fauna** después sin reescribir el núcleo.

## Idioma (estricto)
- **Código** (identificadores, comentarios, nombres de archivo, mensajes de commit) y **documentación técnica (ADRs, README, PLAN)**: **inglés**.
- **Todo texto de usuario y toda la narrativa/crónica del mundo**: **español**, centralizado en un módulo de gramática/strings.

## Stack
- **Vite + TypeScript estricto.** ESLint + Prettier con **gating** (CI falla si no pasa). **Vitest** para tests.
- Render: **Canvas 2D detrás de una interfaz `Renderer`** (costura para migrar a WebGL/PixiJS cuando haga falta). Sin dependencias pesadas sin ADR.
- Sin backend. 100% client-side, desplegable como estático.

## Proceso de trabajo (síguelo así)
1. **No escribas código de aplicación todavía.** Primero entrega: **(a)** ADRs para las decisiones duras (stack; determinismo + seed; ECS; costura de render; modelo de tiempo; narrativa procedural; "el individuo como único agente"; licencia copyleft); **(b)** un plan de milestones con criterios de aceptación. **Espera aprobación.**
2. Implementa **fase por fase**. Al terminar cada fase: tests de regresión verdes, lint verde, y **detente para revisión**. **Nunca hagas commits autónomos.**
3. Crea un ADR cada vez que tomes una decisión arquitectónica nueva. **Nunca violes un ADR en silencio.**
4. **Tests de regresión:** dado un seed, el hash del estado del mundo (y métricas como la curva de población) en el tick N es estable. Unit tests en PRNG, utility-AI, dinámica de opinión y detección de comunidades. **No** tests de output visual.

## Alcance v1 — fases
- **Fase 0 · Cimientos.** Proyecto Vite/TS, lint+tests con gating, PRNG sembrado, loop de timestep fijo desacoplado del render (Canvas 2D tras `Renderer`), ECS mínimo, contrato de ciclo de vida (`init/update/render/dispose`), seed en la URL (`?seed=`), controles nuevo-mundo/pausa/velocidad. *Aceptación:* mismo seed → mismo hash de estado en el tick N.
- **Fase 1 · Vida.** Seres con genes (agresión, curiosidad, piedad, sociabilidad, ambición, lealtad), necesidades (hambre, descanso, seguridad, reproducción, pertenencia, estatus), edad/vida, salud, memoria, nombre (culturegen). Mundo 2D con recursos que se regeneran y capacidad de carga. **Utility-AI** para elegir acción (forrajear, comer, descansar, huir, buscar pareja, reproducir con herencia+mutación, socializar, vagar). Nacimiento/muerte. Clic en un ser → biografía. Crónica procedural básica en español. *Aceptación:* el mundo corre minutos sin extinguirse ni explotar; población oscila; curva de población reproducible por seed.
- **Fase 2 · Sociedad.** Grafo de afinidad (proximidad + similitud de genes + memoria compartida) → **detección de comunidades** → clanes con nombre, color y territorio. Clan como vista derivada. Conductas de clan (cooperación, reparto de recursos). Páginas de clan en "crónicas". *Aceptación:* emergen clanes distinguibles que persisten/se disuelven; su saga se lee coherente.
- **Fase 3 · Creencias.** La creencia es un objeto con vector; se transmite por **dinámica de confianza acotada** (Deffuant / Hegselmann-Krause); **cisma** cuando la distancia de creencias supera un umbral. Profetas/herejes emergen de extremos de genes + eventos (memoria de mártir → religión). Páginas de ideología. *Aceptación:* ideologías se forman, se difunden y se escinden en escala de tiempo observable.
- **Fase 4 · Civilización y conflicto.** Clanes se federan → **naciones** (nombre, estandarte, capital = asentamiento más denso → ciudad). Asentamientos como estructuras derivadas por densidad. Conflicto por **escasez de recursos** O **distancia ideológica** entre polities vecinas → incursiones/guerra; muertes/héroes/mártires alimentan la crónica. **Director** completo (ver abajo). *Aceptación:* una sola sesión produce de forma fiable al menos **un arco dramático legible** (una guerra, un cisma-guerra, un auge-y-caída) en pocos minutos.

## El Director (la salsa secreta)
Sistema transversal y **determinista** (función del estado + PRNG). Aparece mínimo en Fase 1 (resalta al ser/hilo más interesante) y madura en Fase 4: **puntúa el potencial dramático** de los hilos (un líder en ascenso, un amor entre clanes enemigos, un hereje, el último sobreviviente), dirige el **foco de cámara** y el **énfasis de la crónica**, y **ajusta el ritmo** (adelanta lo aburrido, frena en el drama). Puede **inyectar presión ambiental sembrada** (sequía, abundancia) para romper estancamientos — siempre determinista.

## Crónica (narrativa procedural)
- Taxonomía de eventos (nacimiento, muerte, hito, formación de clan, migración, conversión, cisma, fundación de fe, incursión, guerra, caída…), cada tipo con una **gramática rica** (plantillas con variación, estilo Tracery / *Dwarf Fortress legends*) que produce **español evocador**, no robótico.
- Feed en vivo a 60fps; eventos dramáticos acentuados; clic en un evento → cámara al sujeto.
- Modo **"crónicas"**: páginas navegables por ser (biografía: nació, linaje, hazañas, creencias, muerte), clan (saga), ideología (dogmas y cismas) y nación.
- **Culturegen:** fonología por cultura → nombres de seres, lugares, dioses e ideologías.

## UI / UX (observador, terrario)
- Canvas full-screen top-down. Seres como formas pequeñas: **tono = clan**, marca = ideología, tamaño = edad/estatus; micro-animación (respiran, se mueven) para sentirse vivos.
- Panel de crónica con scroll en vivo.
- Clic en ser → biografía; clic en etiqueta de clan/ideología/nación → su página.
- Barra superior: **seed compartible** (botón "copiar mundo"), "nuevo mundo", pausa, velocidad (1×/2×/4×/8×), época/población/#clanes.
- Estética por defecto: **"terrario científico"** — fondo oscuro, tipografía limpia, máxima legibilidad. Theming (criaturas pixel) intercambiable después.

## No-objetivos de v1
Sin LLM. Sin fauna (pero arquitectura lista). Sin intervención del jugador (observador puro). Sin backend/multiplayer. Sin persistencia más allá del seed en la URL.

## Presupuesto de rendimiento
Cientos de seres a **60fps estables** en una laptop. Particiona el espacio (grid / hash espacial) donde el costo sea O(n²) — afinidad, vecindad. Mantén el sim desacoplado para poder moverlo a un Web Worker si hace falta.

## Decisiones por defecto (puedes cuestionarlas en tus ADRs)
- Nombre: **Arcadia**.
- Render: **Canvas 2D** tras una costura `Renderer` (no WebGL en v1).
- Estética: **terrario científico**.
- El Director **inyecta presión ambiental sembrada** (sequías).
- v1 abarca **todas las fases 0–4** (incluye la capa civilizacional).
