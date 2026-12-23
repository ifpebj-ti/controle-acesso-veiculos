data "oci_objectstorage_namespace" "backup" {
  compartment_id = var.tenancy_ocid
}

resource "oci_kms_vault" "backup" {
  compartment_id = var.backup_compartment_ocid
  display_name   = "${var.resource_prefix}-backup-vault"
  vault_type     = "DEFAULT"
  freeform_tags  = var.freeform_tags

  lifecycle {
    prevent_destroy = true
  }
}

resource "oci_kms_key" "backup" {
  compartment_id      = var.backup_compartment_ocid
  display_name        = "${var.resource_prefix}-backup-key"
  management_endpoint = oci_kms_vault.backup.management_endpoint
  protection_mode     = "HSM"
  freeform_tags       = var.freeform_tags

  key_shape {
    algorithm = "AES"
    length    = 32
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "oci_objectstorage_bucket" "backup" {
  compartment_id        = var.backup_compartment_ocid
  namespace             = data.oci_objectstorage_namespace.backup.namespace
  name                  = var.bucket_name
  access_type           = "NoPublicAccess"
  kms_key_id            = oci_kms_key.backup.id
  is_bucket_key_enabled = true
  object_events_enabled = true
  storage_tier          = "Standard"
  versioning            = "Disabled"
  freeform_tags         = var.freeform_tags

  depends_on = [oci_identity_policy.object_storage_key_usage]

  retention_rules {
    display_name = "retain-backups-for-35-days"

    duration {
      time_amount = 35
      time_unit   = "DAYS"
    }

    time_rule_locked = var.retention_lock_time
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "oci_objectstorage_object_lifecycle_policy" "backup" {
  namespace = data.oci_objectstorage_namespace.backup.namespace
  bucket    = oci_objectstorage_bucket.backup.name

  depends_on = [oci_identity_policy.object_storage_lifecycle]

  rules {
    action      = "DELETE"
    is_enabled  = true
    name        = "delete-after-protected-window"
    target      = "objects"
    time_amount = 36
    time_unit   = "DAYS"
  }

  rules {
    action      = "ABORT"
    is_enabled  = true
    name        = "abort-incomplete-uploads"
    target      = "multipart-uploads"
    time_amount = 1
    time_unit   = "DAYS"
  }
}

resource "oci_identity_dynamic_group" "backup_instance" {
  compartment_id = var.tenancy_ocid
  name           = "${replace(var.resource_prefix, "-", "_")}_backup_instance"
  description    = "Compute instance authorized to publish protected database backups."
  matching_rule  = "instance.id = '${var.backup_instance_ocid}'"
  freeform_tags  = var.freeform_tags
}

resource "oci_identity_policy" "backup_runtime" {
  compartment_id = var.tenancy_ocid
  name           = "${var.resource_prefix}-backup-runtime"
  description    = "Least-privilege upload and monitoring permissions for the backup instance."

  statements = [
    "Allow dynamic-group ${oci_identity_dynamic_group.backup_instance.name} to read buckets in compartment id ${var.backup_compartment_ocid}",
    "Allow dynamic-group ${oci_identity_dynamic_group.backup_instance.name} to manage objects in compartment id ${var.backup_compartment_ocid} where all {target.bucket.name='${oci_objectstorage_bucket.backup.name}', any {request.permission='OBJECT_CREATE', request.permission='OBJECT_INSPECT'}}",
    "Allow dynamic-group ${oci_identity_dynamic_group.backup_instance.name} to use metrics in compartment id ${var.backup_compartment_ocid}"
  ]
}

resource "oci_identity_policy" "object_storage_key_usage" {
  compartment_id = var.tenancy_ocid
  name           = "${var.resource_prefix}-object-storage-key-usage"
  description    = "Allows regional Object Storage to use only the backup encryption key."

  statements = [
    "Allow service objectstorage-${var.region} to use keys in compartment id ${var.backup_compartment_ocid} where target.key.id='${oci_kms_key.backup.id}'"
  ]
}

resource "oci_identity_policy" "object_storage_lifecycle" {
  compartment_id = var.tenancy_ocid
  name           = "${var.resource_prefix}-object-storage-lifecycle"
  description    = "Allows regional Object Storage to expire backups and abort incomplete uploads in the protected bucket."

  statements = [
    "Allow service objectstorage-${var.region} to manage object-family in compartment id ${var.backup_compartment_ocid} where all {target.bucket.name='${var.bucket_name}', any {request.permission='BUCKET_INSPECT', request.permission='BUCKET_READ', request.permission='OBJECT_INSPECT', request.permission='OBJECT_DELETE'}}"
  ]
}

resource "oci_identity_policy" "backup_recovery" {
  compartment_id = var.tenancy_ocid
  name           = "${var.resource_prefix}-backup-recovery"
  description    = "Read-only access to protected backups for the approved recovery group."

  statements = [
    "Allow group ${var.recovery_group_name} to read buckets in compartment id ${var.backup_compartment_ocid}",
    "Allow group ${var.recovery_group_name} to read objects in compartment id ${var.backup_compartment_ocid} where target.bucket.name='${oci_objectstorage_bucket.backup.name}'"
  ]
}

resource "oci_identity_policy" "key_custody" {
  compartment_id = var.tenancy_ocid
  name           = "${var.resource_prefix}-backup-key-custody"
  description    = "Vault and key governance for the designated custodians."

  statements = [
    "Allow group ${var.key_custodian_group_name} to read vaults in compartment id ${var.backup_compartment_ocid}",
    "Allow group ${var.key_custodian_group_name} to manage keys in compartment id ${var.backup_compartment_ocid}"
  ]
}

resource "oci_identity_policy" "backup_audit" {
  compartment_id = var.tenancy_ocid
  name           = "${var.resource_prefix}-backup-audit"
  description    = "Read-only visibility into backup configuration and operational evidence."

  statements = [
    "Allow group ${var.auditor_group_name} to inspect object-family in compartment id ${var.backup_compartment_ocid}",
    "Allow group ${var.auditor_group_name} to read audit-events in compartment id ${var.backup_compartment_ocid}",
    "Allow group ${var.auditor_group_name} to read metrics in compartment id ${var.backup_compartment_ocid}",
    "Allow group ${var.auditor_group_name} to read alarms in compartment id ${var.backup_compartment_ocid}"
  ]
}

resource "oci_monitoring_alarm" "missing_backup" {
  count = var.alarm_topic_ocid == null ? 0 : 1

  compartment_id        = var.backup_compartment_ocid
  metric_compartment_id = var.backup_compartment_ocid
  namespace             = "controle_acesso_veiculos"
  display_name          = "${var.resource_prefix}-missing-daily-backup"
  body                  = "The daily protected backup heartbeat is overdue. Follow the recovery runbook."
  destinations          = [var.alarm_topic_ocid]
  is_enabled            = true
  query                 = "BackupSuccess[24h]{bucketName = \"${oci_objectstorage_bucket.backup.name}\"}.groupBy(bucketName).absent(72h)"
  severity              = "CRITICAL"
  pending_duration      = "PT1H"
  resolution            = "1m"
  freeform_tags         = var.freeform_tags
}

# Continuous WAL archiving alarms (Issue #312, ADR 0014). The uploader timer publishes
# these metrics every five minutes from the homologation VM.
locals {
  wal_alarms = {
    wal-archive-lag = {
      body     = "WAL archiving is more than one hour behind; the one-hour RPO is at risk. Follow the WAL archive runbook."
      query    = "WalArchiveLagSeconds[5m]{bucketName = \"${oci_objectstorage_bucket.backup.name}\"}.max() > 3600"
      severity = "CRITICAL"
      pending  = "PT5M"
    }
    wal-uploader-silent = {
      body     = "The WAL uploader heartbeat is missing for 30 minutes. Check the cav-wal-archive timer on the VM."
      query    = "WalUploaderHeartbeat[5m]{bucketName = \"${oci_objectstorage_bucket.backup.name}\"}.groupBy(bucketName).absent(30m)"
      severity = "CRITICAL"
      pending  = "PT5M"
    }
    database-disk-usage = {
      body     = "The PostgreSQL data filesystem is above 80% usage. Free space before WAL or data writes fail."
      query    = "DataVolumeUsedPercent[5m]{bucketName = \"${oci_objectstorage_bucket.backup.name}\"}.max() > 80"
      severity = "WARNING"
      pending  = "PT10M"
    }
    stale-base-backup = {
      body     = "The latest physical base backup is older than eight days; PITR replay time and retention coverage are at risk."
      query    = "BaseBackupAgeSeconds[30m]{bucketName = \"${oci_objectstorage_bucket.backup.name}\"}.max() > 691200"
      severity = "WARNING"
      pending  = "PT30M"
    }
  }
}

resource "oci_monitoring_alarm" "wal" {
  for_each = nonsensitive(var.alarm_topic_ocid != null) ? local.wal_alarms : {}

  compartment_id        = var.backup_compartment_ocid
  metric_compartment_id = var.backup_compartment_ocid
  namespace             = "controle_acesso_veiculos"
  display_name          = "${var.resource_prefix}-${each.key}"
  body                  = each.value.body
  destinations          = [var.alarm_topic_ocid]
  is_enabled            = true
  query                 = each.value.query
  severity              = each.value.severity
  pending_duration      = each.value.pending
  resolution            = "1m"
  freeform_tags         = var.freeform_tags
}
