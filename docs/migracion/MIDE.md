# MIDE en Transformación Digital

MIDE se sirve desde `https://transformaciondigital.uacj.mx/mide`. Comparte el inicio Microsoft y las dos horas de sesión de TDV2. «Mi espacio» consulta la publicación de cada sitio. Cuando la persona tiene Administración asignada, `/mide` abre su ruta publicada. En su ausencia abre el primero de Mapa de trazabilidad, Guía de uso y Glosario según el orden de Nexo. Quien carece de los cuatro recibe el estado de acceso con regreso a «Mi espacio». Con acceso exclusivo a MIDE se puede entrar desde el primer inicio de sesión.

## Indicadores de Política y mapa de trazabilidad

La clave de un indicador se asigna al confirmar el alta. El primer indicador puede usar `IP1.1.1`; los siguientes usan `IP1.1.1-2`, `IP1.1.1-3` y sucesivos. Las claves archivadas quedan reservadas. Las fichas usan el identificador del indicador y el campo `parent` de cada acción. «Pesos y acciones» prepara las altas en un borrador y confirma sus pesos en una transacción cuando las acciones computables suman exactamente 100 %. Las metas se validan por año. La decisión de revisión de cada indicador o acción se guarda desde su ficha administrativa y alimenta el filtro de decisión del mapa. Las ediciones anteriores se abren con la decisión vacía.

La publicación Nexo de `mapa` controla el acceso de lectura a ambas vistas. «Política y Plan» distingue las acciones propias y las contribuciones por lineamiento. «Rendición de cuentas» cruza los reportes del ejercicio con las acciones, los lineamientos y el PIDE. La ficha enlaza a los registros editables en Administración cuando la persona tiene ese permiso. Las actividades DGESUI, las metas POA y el indicador PIDE del instrumento original se consultan en el mapa. «Modificar en Administración» abre el registro seleccionado. Para cada actividad DGESUI, meta POA e indicador PIDE, el administrador puede actualizar el nombre y las acciones vinculadas dentro de Rendición de cuentas de Administración. El cambio vuelve a aparecer en el mapa, comparte la versión del catálogo y queda en la bitácora. Los respaldos nuevos incluyen esos campos. Al restaurar un respaldo anterior, se conserva la información de reportes ya guardada.

**Migración requerida.** `20261207120000_MapReporting` añade la columna JSONB `Reporting` a `mide_edicion` e inicializa cinco actividades DGESUI, dos metas POA y un indicador PIDE con sus vínculos. Conserva la versión de edición, el catálogo existente y la bitácora. El operador la aplica en la base de trabajo de MIDE con el comando de `MideDbContext` de la sección de migraciones. Se utilizan las conexiones y los permisos de tabla existentes.

## Navegación entre módulos y guardado en Administración

Los enlaces del menú conservan sus rutas publicadas por Nexo. En la pestaña actual, el navegador pide los datos del módulo al servidor y React cambia el contenido principal. El lateral conserva su nodo, el logotipo y la cuenta. El Glosario abierto desde la Guía sigue siendo un diálogo. Al cerrarlo se recuperan el foco y la posición de lectura.

Los botones de guardado comparan los datos del formulario con la última edición confirmada. Los catálogos en tabla envían las filas modificadas, las altas y las bajas en un lote. Las fichas distinguen los cambios de campos, pesos y evaluación anual. Buscar, cambiar el formato de un JSON equivalente o devolver los valores a su estado anterior deja el formulario sin cambios. Durante el envío se muestra «Guardando…». Una respuesta fallida conserva el borrador.

| Parte de la revisión | Archivos |
|---|---|
| Navegación e interacción del Glosario | `ClientApp/resources/js/pages/Mide.tsx` y `ClientApp/resources/js/mide/Glossary.tsx` |
| Comparación y envío | `catalog.ts`, `useCatalogDraft.tsx`, `SaveButton.tsx` y `Administration.tsx`, bajo `ClientApp/resources/js/mide/` |
| Formularios y diálogos de Administración | `InlineCatalog.tsx`, `InstitutionalCatalogs.tsx`, `AdvancedCatalog.tsx`, `CatalogEditor.tsx`, `Review.tsx`, `Indicator.tsx`, `IndicatorDesign.tsx` y `RecordDetail.tsx` del mismo directorio |
| Estados visuales | `ClientApp/resources/css/mide-administration.css` |
| Pruebas en Edge | `ClientApp/tests/browser/mide-native.mjs`, `mide-navigation-drafts.mjs` y `mide-admin-guardados.mjs` del mismo directorio |
| Documentación | `docs/migracion/MIDE.md` y `ESTADO_MIGRACION.md` |

## Vencimiento y nueva entrada

El límite es de 120 minutos desde el inicio original. En la reproducción con Edge, adelantar el temporizador de la pestaña bastaba para salir a `/` aunque `POST /session/expire` respondiera 200. Un anuncio atrasado de otra pestaña también podía enviar la sesión nueva a la portada. Ahora la pestaña coteja su propia sesión con el servidor. Si alcanzó el límite estimado y no obtiene respuesta, cubre la vista privada y reintenta la comprobación. Una respuesta vigente permite retomar la vista con el vencimiento original.

Si la comprobación en segundo plano detecta el vencimiento, recibe 401 y la pestaña vuelve una sola vez a la portada. La portada permanece allí hasta la siguiente navegación del usuario.

Al abrir directamente `/mide`, `/mide/` o una página de módulo, TDV2 completa el cierre de la sesión vencida y responde al primer GET con 302 a `/connect`. El mismo flujo atiende una sesión ya marcada como terminada. El parámetro `returnUrl` conserva el destino local validado, incluida la consulta. Por ejemplo, tras autenticar a la persona y verificar su acceso en Nexo, `/mide/administracion?pestana=glosario` abre el Glosario administrativo. Las API con sesión vencida responden 401.

### Distinguir el proxy de la aplicación

En la pestaña afectada, activar **Conservar registro** en Red antes de la salida. Anotar la hora, la URL visible, el método, la ruta y el estado de los documentos y de `/session/status` o `/session/expire`. En respuestas 302, anotar el destino local. En una comprobación 200, basta el tiempo restante (`expires_at - server_now`). Omitir identificadores, cookies y parámetros del callback de Microsoft.

Desde el servidor, comparar las respuestas al mismo GET anónimo por Nginx y por el upstream configurado para ese sitio. Sustituir el ejemplo de `upstream` por la dirección real de Kestrel que usa su `proxy_pass`. Estos comandos de lectura se detienen en la primera respuesta.

```bash
host=transformaciondigital.uacj.mx
upstream=http://127.0.0.1:5000
probe() {
  curl -sS --max-time 10 -H 'Accept: text/html' -D - -o /dev/null "$@" |
    awk '/^HTTP\// || tolower($1) == "content-type:" || tolower($1) == "x-tdv2-session-expired:" {print}
         tolower($1) == "location:" {dest=$2; if (dest !~ /^\/connect\?returnUrl=/) sub(/\?.*/, "", dest); print "Location:",dest}'
}
for ruta in /mide '/mide/administracion?pestana=glosario'; do
  probe --resolve "$host:443:127.0.0.1" "https://$host$ruta"
  probe -H "Host: $host" -H 'X-Forwarded-Proto: https' "$upstream$ruta"
done
```

Sin sesión previa se espera 302 a `/connect` con el destino solicitado. Si Kestrel da ese 302 y Nginx da 200 con la portada o cambia el destino a `/`, revisar en el virtual host de ese dominio las reglas para `/mide` y `/mide/`, incluidas `try_files`, `error_page` y `proxy_intercept_errors`. Si ambos coinciden, contrastar la secuencia de la pestaña afectada con la hora y el estado upstream de esa solicitud. El sondeo anónimo comprueba el enrutamiento y la prueba en la pestaña distingue el estado de su sesión.

### Archivos de la corrección de acceso

- El servidor resuelve el retorno en `tdv2/Web/SessionExpiryMiddleware.cs` y `tdv2/Web/DomainProblemResponse.cs`.
- El cliente coordina las pestañas en `ClientApp/resources/js/app.tsx` y, bajo `ClientApp/resources/js/lib/`, en `navigation.tsx`, `session-deadline.ts` y `session-lifetime-client.ts`.
- Los recorridos de navegador están en `ClientApp/tests/browser/mide-native.mjs`, `mide-session.mjs` y `session-expiry-native.mjs` del mismo directorio. Este último espera la siguiente ventana si el inicio Microsoft sintético recibe 429.
- La prueba del reloj y el control de la publicación sintética están en `ClientApp/tests/frontend/session-deadline.test.mjs` y `tests/TDV2.NativeVerification/DigitalTests.cs`.
- La documentación está en `docs/migracion/MIDE.md` y `ESTADO_MIGRACION.md`.

## Configuración por ambiente

En **Visual Studio → proyecto tdv2 → Administrar secretos de usuario**, combinar estas tres propiedades con las actuales. Los hosts, bases, cuentas y contraseñas del ejemplo son ficticios. El ID 5 corresponde al Nexo local indicado por el operador.

```json
{
  "Mide:Nexo:ApplicationId": "5",
  "ConnectionStrings:MideNexo": "Host=nexo.ejemplo.invalid;Port=5432;Database=nexo_ejemplo;Username=publicacion_mide;Password=CAMBIAR_NEXO;SSL Mode=VerifyFull",
  "ConnectionStrings:Mide": "Host=postgres.ejemplo.invalid;Port=5432;Database=mide_ejemplo;Username=mide_web;Password=CAMBIAR_MIDE;SSL Mode=VerifyFull"
}
```

En el entorno privado del servicio ASP.NET en el servidor, las mismas tres claves se expresan así. Sustituir el ID por el de **esa publicación** y los valores de ejemplo por los aprobados. Para una CA privada, añadir `Root Certificate=/ruta/a/ca.pem` a la cadena correspondiente si la CA requiere configuración explícita.

```ini
Mide__Nexo__ApplicationId=5
ConnectionStrings__MideNexo="Host=nexo.ejemplo.invalid;Port=5432;Database=nexo_ejemplo;Username=publicacion_mide;Password=CAMBIAR_NEXO;SSL Mode=VerifyFull"
ConnectionStrings__Mide="Host=postgres.ejemplo.invalid;Port=5432;Database=mide_ejemplo;Username=mide_web;Password=CAMBIAR_MIDE;SSL Mode=VerifyFull"
```

La instalación usa la configuración Microsoft, las claves de protección y `ConnectionStrings:Tdv2` del portal. El origen de producción es `Microsoft__PublicOrigin=https://transformaciondigital.uacj.mx` y el retorno OAuth compartido es `https://transformaciondigital.uacj.mx/connect`. El proxy debe enviar `/mide` y sus subrutas al mismo backend. La restauración admite solicitudes de hasta 6 000 000 bytes en `POST /mide/api/administracion`; cotejar ese límite con el del proxy si se utilizarán respaldos grandes.

## Publicación Nexo

Con la cuenta de lectura de MIDE, la comprobación de destino es:

```sql
SELECT id, clave, nombre, activo, nivel_control FROM public.nexo_aplicacion;
```

Se espera exactamente una fila, con el ID configurado, `mide`, `true` y nivel 2. El productor determina la publicación por la cuenta PostgreSQL. TDV2 consulta `nexo_usuarios`, `nexo_usuario_rol`, `nexo_modulos` y `nexo_modulo_rol`. El productor filtra altas, bajas, suspensiones y concesiones vigentes. La cuenta requiere lectura de esas vistas y de `nexo_aplicacion`.

El primer vínculo de Microsoft busca coincidencias por las direcciones verificadas en las publicaciones configuradas, incluida MIDE. Una vez acreditado, el ID canónico identifica a la persona en cada sitio. Un fallo de MIDE genera un aviso y los usuarios ya vinculados pueden abrir los otros sitios comprobados. Para un primer vínculo, si una publicación configurada está caída y no se puede demostrar la unicidad de la identidad, se difiere el vínculo hasta poder comprobarla.

El servidor cruza los roles MIDE con las asignaciones y usa las rutas publicadas bajo `/mide`. Comprueba cada página, incluso al pedir HTML directamente, y cada escritura. El rol efectivo `supervisor` o `administrador` requiere una asignación de `administracion` para leer las catorce pestañas. Para cambiar datos o descargar un respaldo, el servidor exige que el propio rol `administrador` tenga esa asignación. Con ambos roles y el módulo asignado sólo a Supervisor, la sesión queda en consulta. Una representación o vista por rol de otro sitio exige volver a la cuenta propia.

## Base de MIDE y migración del operador

Preparar una base de trabajo PostgreSQL independiente para MIDE. Desde la raíz del código, con el SDK y la herramienta EF de la solución, revisar el SQL y el destino con la cuenta de migración. La cuenta de migración debe poder crear el esquema de tablas e historial en esa base. Para el paso administrativo, proporcionar su conexión por el canal privado habitual.

```powershell
dotnet ef migrations script --idempotent --context MideDbContext --project tdv2 --output .artifacts/mide-migracion.sql -- --environment Development
dotnet ef database update --context MideDbContext --project tdv2 -- --environment Development
```

Para la ejecución explícita con configuración del servidor:

```bash
dotnet ef database update --context MideDbContext --project tdv2 -- --environment Production
```

La migración `20261202103837_InitialMide` crea `mide_edicion`, la fila de control y `mide_bitacora`. EF registra su versión en `public."__MideMigrationsHistory"`. La aplicación lee el catálogo original del paquete hasta la primera edición. El primer guardado almacena la edición completa en PostgreSQL. El arranque web sólo registra el contexto EF.

Después de la migración, estos son los permisos de ejemplo para la **cuenta web en la base de MIDE**. Ajustar el nombre de la cuenta al ambiente.

```sql
GRANT CONNECT ON DATABASE mide_ejemplo TO mide_web;
GRANT USAGE ON SCHEMA public TO mide_web;
GRANT SELECT, UPDATE ON public.mide_edicion TO mide_web;
GRANT SELECT, INSERT ON public.mide_bitacora TO mide_web;
GRANT USAGE ON SEQUENCE public."mide_bitacora_Id_seq" TO mide_web;
```

## Administración

Las cuatro filas de navegación colocan el grupo a la izquierda en escritorio y encima de sus pestañas en móvil. Cada pestaña tiene los controles de su catálogo. El Supervisor conserva la organización y los detalles en modo lectura. [Comparación de las 14 pestañas, las fichas y la bitácora](evidencia-mide-administracion/README.md).

| Grupo | Pestaña | Funciones |
|---|---|---|
| Revisión | Ratificación | Selección por fase o Política, filtro de área, revisión de acciones y metas, cambio de estado individual o en bloque, ajuste de pesos y registro de la operación. La ficha permite editar el nombre, las metas y los pesos. «Agregar acción» confirma el alta en ese momento. «Cancelar» conserva esa alta confirmada y descarta los demás cambios pendientes de la ficha. La ratificación en bloque conserva las acciones en validación. |
| Política | Pilares | Nombre, descripción, objetivos y áreas responsables; restablecimiento. |
| Política | Lineamientos | Alta y edición de referencia, temática, acción, texto y pilar. Las referencias originales se pueden restablecer. La baja de una referencia nueva comprueba sus dependencias. |
| Política | Indicadores | Alta de varios indicadores por lineamiento con clave asignada en el servidor, metas anuales, estado, responsables, diseño y baja lógica o reactivación. La ficha vinculada muestra los seis criterios SMART y permite guardar la evaluación anual OCDE-CAD y sus hallazgos. |
| Política | Acciones | Alta, edición, indicador, lineamientos, área, tipo, eje, medición compartida, unidad, fórmula, línea base, metas, fuente, evidencia, estado y archivo. |
| Plan de Transformación Digital | Metas | Alta, nombre, fase, orden, archivo y reactivación. Se comprueban las acciones asociadas antes de archivar. |
| Plan de Transformación Digital | Indicadores | Alta, meta vinculada, dimensión, objetivos, estado, metas anuales, diseño y archivo. |
| Plan de Transformación Digital | Acciones | Alta, indicador, nivel de seguimiento, diseño, peso, responsables, instrumento y campo de origen, línea base, metas y archivo. |
| Otros catálogos | Instrumentos | Alta y edición de la herramienta, secciones, campos, unidades y cifras destacadas. Edición avanzada de secciones en JSON. |
| Otros catálogos | Rendición de cuentas | Edición de clave y nombre de unidades POA, guardado conjunto de cada lote de ejes y líneas PIDE, lineamientos vinculados y textos DGESUI. |
| Otros catálogos | Glosario | Búsqueda, conteos, edición de varias filas y fila de alta. «Guardar glosario» envía las altas, ediciones y bajas en un lote. La baja registra la clave y el término en la bitácora. Esta pestaña usa la asignación de Administración, incluso para quien carece de Glosario en el menú. |
| Otros catálogos | Tablero y configuración | Fases en foco, periodos, consideraciones, títulos, visibilidad y orden de elementos, textos, nombres y umbrales del semáforo y edición avanzada de los marcos de Política, PITD y DGTI. |
| Otros catálogos | Priorización | Pesos relativos de los ocho criterios, entre 0.5 y 5 en pasos de 0.5, y restablecimiento a pesos iguales. |
| Otros catálogos | Respaldo y bitácora | Descarga y restauración de catálogos en el formato propio `mide-2026-v1`, con validación y confirmación. La vista muestra los 100 movimientos recientes. PostgreSQL conserva todo el historial. |

## Guía de uso y Glosario

En `/mide/guia` se puede leer la organización de la Política y el Plan, el método de ratificación, las acciones y sus pesos, el registro y cálculo de avances y los referentes metodológicos del HTML. La guía toma de la edición vigente el número de pilares y lineamientos, las fases en foco y los nombres y umbrales del semáforo. Las explicaciones de las pantallas pendientes siguen disponibles. La referencia interna a la Matriz queda deshabilitada.

En `/mide/glosario` se puede buscar una sigla o un término, leer su definición y filtrar por grupo. La guía también presenta el catálogo al pie y permite abrirlo en un diálogo cuando la persona tiene asignado Glosario. Cada apertura del diálogo consulta el catálogo vigente y comprueba otra vez el permiso en `GET /mide/api/glosario`. Al cerrar con Escape o con el botón se recuperan el foco, la búsqueda de la guía y la posición de lectura. Una persona con sólo Guía puede recorrer todo el texto. Administración, la ruta pública de consulta y el diálogo utilizan la misma edición de PostgreSQL.

Los ocho módulos pendientes se muestran deshabilitados únicamente si están asignados, en el orden de Nexo. Las rutas directas y los endpoints propios comprueban la disponibilidad en el servidor. La entrada publicada de Matriz sigue siendo `matriz` en `/mide/matriz`, con `mir` como identificador interno del HTML.

Los corresponsables de pilares, lineamientos, metas e instrumentos se guardan junto con la edición del catálogo. Al leer ediciones o respaldos anteriores, el servidor completa sólo el campo de corresponsabilidad que falte usando la asignación del instrumento original. Las áreas y los campos ya guardados se conservan. La evaluación anual por indicador se guarda en la misma edición, con seis valoraciones, nota y fecha del servidor por año. Las ediciones anteriores se abren con la evaluación vacía cuando ésta falta. El cambio utiliza la migración y las tres claves de configuración existentes.

El contrato inicial procede del HTML entregado, SHA-256 `BBD34ED74FAABB60E2EE14AAF6566F8E6619143E8157E16A16D1DB9FC60AFEB9`. Contiene los 25 hitos o metas del Plan, 25 indicadores del Plan, 47 indicadores de Política, 71 acciones del Plan, 75 de Política, 4 instrumentos y 70 términos originales. Las trece acciones que originalmente comparten mediciones con otras acciones de Política conservan ese vínculo. Para nuevas mediciones compartidas el editor ofrece las acciones del Plan.

Cada cambio exige CSRF, contexto propio y versión vigente. Las relaciones cruzan varias pestañas, por lo que la versión corresponde al catálogo completo. Si dos personas parten de la misma versión, la primera confirma y la segunda recibe HTTP 409 para recargar y revisar sus cambios. El servidor valida el catálogo resultante y confirma la edición y su bitácora en una transacción. La auditoría conserva la cuenta canónica y los identificadores de tenant y objeto de Microsoft en el servidor.

## Comparación visual

Se compararon en Edge Administración, Guía y Glosario a 1280 × 800 y 390 × 844. La galería incluye el diálogo original, la ruta propia de consulta en TDV2, el menú móvil y las fichas por rol. [Comparación de los tres módulos](evidencia-mide-apoyo/README.md).

Esta revisión utiliza el esquema EF y las tres claves de configuración indicadas arriba. Una instalación que ya guarda en PostgreSQL puede conservar su base y sus secretos actuales.

## Archivos de la revisión de Administración

| Parte | Archivos |
|---|---|
| Distribución y revisión | `ClientApp/resources/js/pages/Mide.tsx`, `ClientApp/resources/css/mide-administration.css`, `ClientApp/resources/js/mide/{Administration,Review,Summary,Indicator,AdminFields}.tsx` |
| Tablas, fichas y edición | `ClientApp/resources/js/mide/{CatalogTable,CatalogEditor,RecordFields,RecordDetail,IndicatorDesign,ActionParent,InlineCatalog,InstitutionalCatalogs,InstrumentSections,AdvancedCatalog,BackupPanel,useCatalogDraft}.tsx`, `ClientApp/resources/js/mide/catalog.ts` |
| Persistencia y validación | `tdv2/Mide/{MideStore,MideCatalog,MideSettings,MideEvaluation}.cs`, `tdv2/Contracts/mide-2026.json` |
| Pruebas y capturas | `tests/TDV2.NativeVerification/MideTests.cs`, `ClientApp/tests/browser/{mide-native,mide-admin-guardados,mide-admin-capturas,mide-admin-comparar}.mjs`, `docs/migracion/evidencia-mide-administracion/` |

## Archivos de la integración de Guía y Glosario

La disponibilidad, las rutas y los datos de lectura cambiaron en `tdv2/Mide/{MideAccess,MideStore}.cs`, `tdv2/Controllers/MideController.cs` y la rama de MIDE de `tdv2/Web/AccessBoundary.cs`.

Los cambios de interfaz están en `ClientApp/resources/js/pages/Mide.tsx`, `ClientApp/resources/js/mide/{Guide,Glossary,Administration}.tsx` y `ClientApp/resources/css/mide.css`. Los recorridos por rol están en `ClientApp/tests/browser/mide-native.mjs` y `tests/TDV2.NativeVerification/{MideTests,DigitalTests}.cs`. El inventario y el estado de migración enlazan la galería.

## Inventario de la integración

| Parte | Archivos |
|---|---|
| Sitio, sesión y publicación | `tdv2/Domain/Access.cs`, `tdv2/Hosting/ServiceRegistration.cs`, `tdv2/Services/MicrosoftLoginService.cs`, `tdv2/Integrations/Nexo/PostgresNexoProfiles.cs`, `tdv2/Web/{PortalSites,ApplicationEntry,PagePaths,AccessBoundary,DomainProblemResponse,RequestBoundaryMiddleware}.cs`, `tdv2/Mide/MideAccess.cs` |
| Datos y operaciones | `tdv2/Controllers/MideController.cs`, `tdv2/Mide/{MideDbContext,MideStore,MideCatalog,MideReports}.cs`, `tdv2/Mide/Migrations/`, `tdv2/Contracts/mide-2026.json` |
| Interfaz | `ClientApp/resources/js/pages/{Mide,AccesoRestringido}.tsx`, `ClientApp/resources/js/mide/`, `ClientApp/resources/css/mide.css` |
| Pruebas | `tests/TDV2.NativeVerification/{DigitalTests,MideTests}.cs`, `ClientApp/tests/browser/{mide-native,mide-mapa}.mjs` |
| Documentación | `ESTADO_MIGRACION.md`, `docs/migracion/{INVENTARIO,MIDE}.md` |

Las pruebas locales usan Microsoft simulado, publicaciones PostgreSQL sintéticas y bases desechables en loopback. Se documentan los comandos y los resultados en el [estado de migración](../../ESTADO_MIGRACION.md). Queda para el operador validar en su instalación el ID y la cuenta de publicación, la cadena TLS, los doce módulos y sus asignaciones, el retorno de Entra, la migración explícita, los permisos de la cuenta web y el tránsito por el proxy del servidor.
