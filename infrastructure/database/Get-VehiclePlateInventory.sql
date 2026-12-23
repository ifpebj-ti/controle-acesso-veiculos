BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

SET LOCAL statement_timeout = '30s';

WITH sources (source) AS (
    VALUES ('vehicles'), ('event_vehicle_authorizations')
),
plates (source, plate) AS (
    SELECT 'vehicles', placa FROM dbo.veiculos
    UNION ALL
    SELECT 'event_vehicle_authorizations', placa FROM dbo.autorizacoes_veiculos_eventos
)
SELECT
    sources.source,
    count(plates.source) AS total,
    count(plates.source) FILTER (WHERE plates.plate IS NULL) AS without_plate,
    count(*) FILTER (
        WHERE plates.plate COLLATE "C" ~ '^[A-Z]{3}([0-9]{4}|[0-9][A-Z][0-9]{2})$'
    ) AS compatible,
    count(*) FILTER (
        WHERE plates.plate COLLATE "C" !~ '^[A-Z]{3}([0-9]{4}|[0-9][A-Z][0-9]{2})$'
    ) AS incompatible
FROM sources
LEFT JOIN plates ON plates.source = sources.source
GROUP BY sources.source
ORDER BY sources.source;

COMMIT;
