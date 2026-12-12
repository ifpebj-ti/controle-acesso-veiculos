BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

\if :{?snapshot}
SET TRANSACTION SNAPSHOT :'snapshot';
\endif

SET LOCAL statement_timeout = '30s';
SET LOCAL TIME ZONE 'UTC';

SELECT json_build_object(
    'capturedAtUtc', transaction_timestamp(),
    'accessCount', access_record.total,
    'lastAccessEntryAtUtc', access_record.latest,
    'auditCount', audit_record.total,
    'lastAuditAtUtc', audit_record.latest
)
FROM (
    SELECT count(*) AS total, max(data_hora_entrada) AS latest
    FROM dbo.registros_acesso
) AS access_record
CROSS JOIN (
    SELECT count(*) AS total, max(data_hora) AS latest
    FROM dbo.auditorias
) AS audit_record;

COMMIT;
