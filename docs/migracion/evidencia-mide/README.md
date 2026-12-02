# Comparación visual de Administración de MIDE

Microsoft Edge en Windows, escala del dispositivo 1, escritorio de 1280 × 800 y móvil de 390 × 844. La referencia se abrió desde el archivo HTML en una sesión nueva. Las capturas de TDV2 proceden de una sesión Microsoft simulada en Kestrel y de dos bases PostgreSQL desechables para datos y publicación de MIDE.

| Vista | HTML original | TDV2 antes de la revisión | TDV2 entregado |
|---|---|---|---|
| Ratificación al entrar, escritorio | [Original](original-escritorio.png) | [Antes](before-escritorio.png) | [Entrega](tdv2-escritorio.png) |
| Ratificación al entrar, móvil y menú contraído | [Original](original-movil.png) | [Antes](before-movil.png) | [Entrega con logotipo](tdv2-movil.png) |
| Ratificación, filtros y filas, escritorio | [Original](original-ratificacion-escritorio.png) | | [Entrega](tdv2-ratificacion-escritorio.png) |
| Ratificación, filtros y filas, móvil | [Original](original-ratificacion-movil.png) | | [Entrega](tdv2-ratificacion-movil.png) |
| Menú móvil desplegado | [Original](original-menu-movil.png) | | [Entrega con logotipo](tdv2-menu-movil.png) |

Las dos fichas muestran **I1, Comité Ejecutivo de Innovación Tecnológica y sus 5 subcomités**, después del mismo guardado en PostgreSQL.

| Administrador | Supervisor |
|---|---|
| [Ficha con edición](ficha-administrador.png) | [Ficha de consulta](ficha-supervisor.png) |

## Decisiones de interfaz

| Diferencia visible | Motivo |
|---|---|
| Logotipo blanco oficial en el lateral y en la barra móvil | Identifica el sitio incluso con el menú contraído. La imagen mantiene su proporción. |
| Ausencia del aviso de modo local y acceso a Mi espacio desde el menú | Los cambios se confirman en PostgreSQL y la sesión pertenece al portal. Esto explica la diferente posición vertical del encabezado. |
| Módulos publicados atenuados y acceso general a Glosario deshabilitado | El menú conserva la ubicación de las herramientas asignadas. Los elementos deshabilitados quedan fuera del recorrido de tabulación. |
| Tablas con desplazamiento horizontal propio y foco visible | Permite leer encabezados y valores largos con teclado o pantalla estrecha, sin arrastrar toda la página. |
| Buscador de indicador o acción junto a los filtros | Localiza una clave entre las filas del alcance seleccionado. |
| Estados de las acciones en la ficha de pesos, botones en un pie fijo y foco de retorno | Permite revisar estados y pesos en el mismo diálogo, cancelar y retomar la fila donde se abrió. Una acción agregada a la ficha se confirma al guardar el conjunto. |
| Ficha de catálogo para editar o consultar el registro completo y botones de fila que se ajustan al ancho | Mantiene accesibles los campos extensos y sus validaciones al trabajar en una pantalla estrecha. Los catálogos editables en conjunto conservan su botón de guardado. |
| Campos de consulta como texto y bitácora accesible al Supervisor | Permite leer y copiar los valores sin ofrecer operaciones que su asignación no autoriza. |

Los contadores se calculan con la edición guardada. La referencia parte de sus valores originales. El ensayo de TDV2 incluye ratificaciones y una acción pasada a validación, lo que explica las diferencias numéricas entre capturas. La comparación utiliza la pantalla obtenida al abrir `#administracion`, incluido el «Resumen general» que la última definición de Administración añade a la vista.
