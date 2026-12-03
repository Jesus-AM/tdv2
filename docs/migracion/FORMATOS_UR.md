# Continuidad de los formatos de Procedimientos institucionales

La ruta y los permisos usan la UR vigente. El formato conserva el ID con el que se creó, el ejercicio de la captura, las versiones por bloque, las exclusiones de ILDA y los envíos originales. El borrador de otro ejercicio conserva las respuestas guardadas al abrirlo. Su autoguardado sigue disponible y respeta el inventario con el que se capturó. Una lectura del listado, del detalle o del estado de colaboración no inserta formatos.

## Diagnóstico de la rama 23000

Ejecutar el [script de solo lectura](../../scripts/diagnostico-formatos-23000.sql) en **tdv2_db**. Se puede pegar completo en pgAdmin o ejecutar desde una conexión de psql con `\i scripts/diagnostico-formatos-23000.sql`. Incluye la raíz y sus descendientes directos e indirectos en cada ejercicio, incluso los marcados como ausentes. Informa la clave, los dos ID (UR y formato), ambos ejercicios, el avance almacenado y la fecha de cada entrega. El envío global del sistema anterior figura como «histórico».

La relación del diagnóstico usa el ID físico. Si se conservó o reutilizó un ID en ejercicios distintos, su formato puede aparecer en más de una fila. El ID y el ejercicio del formato permiten reconocer esa repetición. Una fila con un ID nuevo y las columnas del formato nulas indica que ese ID carece de formato físico. Buscar la misma clave en el ejercicio anterior para localizar la captura. Dos ID de formato distintos con datos merecen revisión. La aplicación verifica además la identidad de la unidad y su cadena de superiores antes de permitir el acceso.

El script funciona con la réplica actual. Cuando está instalada la migración, utiliza automáticamente la vista histórica. Si el SII ya sobrescribió en el mismo ID la jerarquía de un ejercicio antes de instalar la migración, la base local puede carecer de esa evidencia. Para resolver un caso así hace falta el catálogo autorizado de ese ejercicio.

## Regla de correspondencia

- Se compara la CVE_UR como texto, incluidos sus ceros iniciales. Para asociar ID distintos se exige correspondencia única de clave, nombre, nivel y cadena de superiores en los catálogos de los ejercicios correspondientes. Una corrección del nombre dentro del mismo ejercicio, ID, clave, nivel y superior conserva la ficha y su encabezado entregado. Si hay un cambio incompatible o dos capturas independientes, el aviso es **Correspondencia de UR pendiente de revisión**. Los registros comprobables pueden consultarse por separado con el alcance correspondiente. Cuando el ejercicio no consta y el mismo ID figura en varios años, el formato queda en revisión con el ejercicio sin confirmar.
- Una reserva que sólo dejó la plantilla vacía, con versión y avance cero y sin envío, puede coexistir con una captura anterior. Se continúa la captura confirmada. Un documento diferente de la plantilla cuenta como captura incluso con versión y avance cero.
- En la rama vigente se aplican la participación configurada y los permisos efectivos de Nexo. El responsable de nivel 2 puede consultar capturas retiradas cuya última jerarquía se vincule a su rama actual. El administrador conserva la consulta institucional. La ausencia se etiqueta con **UR no existe en el catálogo vigente** cuando el último resumen de publicación SII acredita el ejercicio y el número de unidades presentes. Una comprobación de conexión o una publicación fallida no acredita el retiro.

## Migración del operador

Desde la raíz del proyecto, con la conexión **Tdv2** apuntando a la base que el operador verificó, aplicar la migración antes de activar la nueva versión.

```powershell
dotnet ef database update 20261203190000_ProcedureUnitHistory --project tdv2/tdv2.csproj --startup-project tdv2/tdv2.csproj --context Tdv2DbContext
```

La migración crea `public.procedimientos_ur_por_ejercicio`, el historial de metadatos de UR y un disparador que conserva la versión anterior de la unidad en la misma transacción en que el SII actualiza sus datos. El historial contiene identificadores y clasificación de unidades. Los formatos, contenidos y envíos existentes permanecen en sus tablas. Si el operador separa propietarios y cuentas de servicio, la cuenta que consulta Procedimientos necesita `SELECT` en la vista y la que publica el catálogo SII necesita `INSERT` en `public.procedimientos_ur_historial`.


## Repetir la verificación de la rama sintética

Desde la raíz, con el cliente compilado y Edge instalado, estos comandos preparan un clúster desechable y ejecutan las pruebas de la rama 23000.

```powershell
dotnet build tdv2.slnx -c Release --no-restore
$env:TDV2_TEST_CASE_PREFIX = 'Edición/continuidad:'
$env:TDV2_TEST_BROWSER_FLOW = 'unit-continuity'
$env:TDV2_TEST_EPHEMERAL_TLS = 'true'
$env:TDV2_TEST_NODE = (Get-Command node -CommandType Application).Source
.\scripts\Test-NativePostgres.ps1 -DirectStart -EditingOnly -NoBuild
```

## Archivos de esta corrección

| Parte | Archivos |
| --- | --- |
| Correspondencia, catálogo y alcance | `tdv2/Domain/Access.cs`, `tdv2/Domain/FormSchema.cs`, `tdv2/Infrastructure/Contracts.cs`, `tdv2/Infrastructure/ProcedureFormDirectory.cs`, `tdv2/Infrastructure/PostgresFormStore.cs`, `tdv2/Web/RequestAccess.cs` |
| Listado, detalle, colaboración y entrega | `tdv2/Services/FormService.cs`, `tdv2/Services/FormEditingService.cs`, `tdv2/Services/ParticipantPhotos.cs` |
| Interfaz | `ClientApp/resources/js/pages/Inicio.tsx`, `ClientApp/resources/js/pages/FormatoUR.tsx`, `ClientApp/resources/js/Components/AreaDirectory.tsx`, `ClientApp/resources/js/lib/area-directory.ts`, `ClientApp/resources/js/types/tdv2.ts` |
| PostgreSQL y diagnóstico | `tdv2/Migrations/20261203190000_ProcedureUnitHistory.cs`, `scripts/diagnostico-formatos-23000.sql` |
| Pruebas en PostgreSQL y verificación del esquema | En `tests/TDV2.NativeVerification/`: `FormContinuityTests.cs`, `NativeTests.cs`, `NativeApplication.cs`, `NativeDatabase.cs`, `FirstStageTests.cs`, `ProcedureValidationTests.cs`, `StageSubmissionTests.cs`, `ApplicationCatalogTests.cs`, `MigrationTests.cs`, `RemoveUsedMediaMigrationTests.cs` y `DatabaseInspection.cs` |
| Recorrido en Edge | `ClientApp/tests/browser/procedure-unit-continuity.mjs` |
| Documentación | `ESTADO_MIGRACION.md`, `docs/migracion/INVENTARIO.md` y esta guía |
