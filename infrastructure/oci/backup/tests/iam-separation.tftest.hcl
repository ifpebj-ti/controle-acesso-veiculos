mock_provider "oci" {}

variables {
  region                   = "sa-saopaulo-1"
  tenancy_ocid             = "ocid1.tenancy.oc1..fixture"
  backup_compartment_ocid  = "ocid1.compartment.oc1..fixture"
  backup_instance_ocid     = "ocid1.instance.oc1.sa-saopaulo-1.fixture"
  recovery_group_name      = "fixture-recovery"
  key_custodian_group_name = "fixture-custody"
  auditor_group_name       = "fixture-audit"
}

run "allows_three_distinct_roles" {
  command = plan
}

run "limits_lifecycle_service_to_the_backup_bucket" {
  command = plan

  assert {
    condition = length(oci_identity_policy.object_storage_lifecycle.statements) == 1 && contains(
      oci_identity_policy.object_storage_lifecycle.statements,
      "Allow service objectstorage-sa-saopaulo-1 to manage object-family in compartment id ocid1.compartment.oc1..fixture where all {target.bucket.name='controle-acesso-veiculos-backups', any {request.permission='BUCKET_INSPECT', request.permission='BUCKET_READ', request.permission='OBJECT_INSPECT', request.permission='OBJECT_DELETE'}}"
    )
    error_message = "Lifecycle must grant only bucket-scoped inspection and deletion to regional Object Storage."
  }
}

run "rejects_auditor_reusing_recovery_group" {
  command = plan

  variables {
    auditor_group_name = "FIXTURE-RECOVERY"
  }

  expect_failures = [var.auditor_group_name]
}

run "rejects_recovery_group_reusing_custody" {
  command = plan

  variables {
    recovery_group_name = "fixture-custody"
  }

  expect_failures = [var.auditor_group_name]
}

run "rejects_an_unnamed_role" {
  command = plan

  variables {
    key_custodian_group_name = ""
  }

  expect_failures = [var.auditor_group_name]
}
