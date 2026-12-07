using Microsoft.EntityFrameworkCore.Migrations;

namespace Tdv2.Mide.Migrations;

public partial class MapReporting : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(name: "Reporting", table: "mide_edicion", type: "jsonb", nullable: true);
        migrationBuilder.UpdateData(table: "mide_edicion", keyColumn: "Id", keyValue: 1, column: "Reporting", value: """
                {
                  "activities": [
                    {
                      "id": "A-2026-1-01",
                      "name": "Mantenimiento y disponibilidad del sitio web institucional",
                      "year": "2026",
                      "period": "2026-B1",
                      "description": "Garantizar la disponibilidad continua del sitio web institucional de la UACJ, asegurando que la comunidad universitaria y el público en general puedan acceder a información sobre programas educativos, servicios y recursos de aprendizaje en línea de manera permanente, como condición tecnológica para una universidad abierta.",
                      "links": [
                        "AP2.9",
                        "AP2.10"
                      ]
                    },
                    {
                      "id": "A-2026-1-02",
                      "name": "Desarrollo e implementación del Dashboard de Finanzas Institucionales",
                      "year": "2026",
                      "period": "2026-B1",
                      "description": "Diseño, desarrollo, validación y liberación formal de un tablero de visualización financiera con tres módulos: Presupuesto, Rector y Configuración. Proyecto coordinado entre la Subdirección de Inteligencia de Datos, el Área de Presupuesto y Contabilidad, y el equipo de desarrollo tecnológico de la DGTI. Digitaliza el análisis del gasto institucional y genera información estratégica en tiempo real para la toma de decisiones.",
                      "links": [
                        "A7.4",
                        "A7.5",
                        "A7.6"
                      ]
                    },
                    {
                      "id": "A-2026-1-03",
                      "name": "Seguimiento a la Política de Innovación Tecnológica Digital",
                      "year": "2026",
                      "period": "2026-B1",
                      "description": "Seguimiento a la política en el proyecto institucional de Transformación Digital",
                      "links": [
                        "A5.2",
                        "A5.3"
                      ]
                    },
                    {
                      "id": "A-2026-1-04",
                      "name": "Inicio de un plan para la Identificación de procesos estratégicos para su modernización y digitalización",
                      "year": "2026",
                      "period": "2026-B1",
                      "description": "Levantamiento y análisis de procesos administrativos e institucionales susceptibles de modernización y automatización, conforme a las metas del POA 2026 (Meta 1, Acción 1). Se documentaron flujos de trabajo y se identificaron oportunidades de digitalización en áreas clave de gestión institucional.",
                      "links": [
                        "A2.4",
                        "A2.5"
                      ]
                    },
                    {
                      "id": "A-2026-1-05",
                      "name": "Gestión y mantenimiento de infraestructura tecnológica e informática institucional",
                      "year": "2026",
                      "period": "2026-B1",
                      "description": "Gestión continua de la infraestructura tecnológica de la UACJ: equipamiento, software institucional, servicios de mantenimiento y conectividad. Esta acción corresponde a la Meta 1, Acción 4 del POA 2026 y constituye la base operativa que soporta todos los proyectos de transformación digital de la institución.",
                      "links": [
                        "AP2.11",
                        "AP2.10"
                      ]
                    }
                  ],
                  "poa": [
                    {
                      "id": "2026-SID-1",
                      "name": "Modernizar y automatizar al menos el 70% de los trámites y servicios institucionales",
                      "year": "2026",
                      "unit": "SID",
                      "links": [
                        "A2.4",
                        "A2.5",
                        "A9.2",
                        "A10.5",
                        "AP2.11",
                        "AP2.10",
                        "AP2.9"
                      ],
                      "pide": []
                    },
                    {
                      "id": "2026-SID-2",
                      "name": "Modernizar y automatizar al menos el 70% de los procesos relacionados con la gestión del patrimonio institucional",
                      "year": "2026",
                      "unit": "SID",
                      "links": [
                        "A5.1"
                      ],
                      "pide": []
                    }
                  ],
                  "pide": [
                    {
                      "id": "PIDE-4.3.1",
                      "name": "Porcentaje de módulos creados o actualizados dentro del Sistema Integral para la sistematización de la información",
                      "lines": [
                        "1.2.3",
                        "1.2.1"
                      ],
                      "links": [
                        "A9.4"
                      ]
                    }
                  ]
                }
                """);
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropColumn(name: "Reporting", table: "mide_edicion");
}
