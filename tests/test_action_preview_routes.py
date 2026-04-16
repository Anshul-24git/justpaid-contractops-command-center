import pytest


def test_action_preview_returns_deterministic_execution_metadata(client):
    response = client.post(
        "/actions/preview",
        json={
            "action_type": "request_billing_review",
            "contract_id": "9fe88cd6-151b-4e98-8478-4455cc89e73c",
            "issue_code": "contract_not_bill_ready",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["action_type"] == "request_billing_review"
    assert payload["execution_mode"] == "approval_required"
    assert payload["owner_hint"] == "ops"
    assert payload["owner_lane"] == payload["owner_hint"]
    assert payload["contracts_affected"] == 1
    assert payload["issue_label"] == "Contracts are not yet ready for billing automation"
    assert payload["justpaid_writeback_supported"] is False
    assert "OpenClaw" in payload["systems_touched"]
    assert payload["orchestration_payload"]["approval_required"] is True
    assert payload["orchestration_payload"]["owner_lane"] == payload["owner_lane"]


def test_batch_action_preview_returns_compact_batch_payload(client):
    response = client.post(
        "/actions/batch-preview",
        json={
            "action_type": "create_review_batch",
            "contract_ids": [
                "9fe88cd6-151b-4e98-8478-4455cc89e73c",
                "6624926b-e6a2-43a8-b7c6-ace0be839ab4",
            ],
            "issue_code": "billing_setup_incomplete",
        },
    )
    payload = response.json()

    assert response.status_code == 200
    assert payload["action_type"] == "create_review_batch"
    assert payload["execution_mode"] == "approval_required"
    assert payload["contracts_affected"] == 2
    assert payload["issue_label"] == "Billing configuration needs refinement"
    assert "remediated together" in payload["reason"]
    assert payload["orchestration_payload"]["contract_ids"] == [
        "9fe88cd6-151b-4e98-8478-4455cc89e73c",
        "6624926b-e6a2-43a8-b7c6-ace0be839ab4",
    ]


@pytest.mark.parametrize(
    ("action_type", "expected_mode"),
    [
        ("notify_slack", "auto"),
        ("request_billing_review", "approval_required"),
        ("create_review_batch", "approval_required"),
        ("prioritize_contract_review", "manual_review"),
        ("confirm_contract_status", "manual_review"),
        ("set_preferred_invoice_day", "approval_required"),
        ("strengthen_recurring_invoice_setup", "approval_required"),
        ("set_renewal_monitoring", "approval_required"),
        ("create_finance_review_task", "approval_required"),
    ],
)
def test_action_preview_execution_mode_mapping(client, action_type, expected_mode):
    response = client.post("/actions/preview", json={"action_type": action_type, "contract_id": "contract-1"})
    payload = response.json()

    assert response.status_code == 200
    assert payload["execution_mode"] == expected_mode


@pytest.mark.parametrize(
    "action_type",
    [
        "request_billing_review",
        "create_review_batch",
        "confirm_contract_status",
        "set_preferred_invoice_day",
        "strengthen_recurring_invoice_setup",
        "set_renewal_monitoring",
        "prioritize_contract_review",
    ],
)
def test_remediation_actions_are_honest_about_justpaid_writeback_support(client, action_type):
    response = client.post("/actions/preview", json={"action_type": action_type, "contract_id": "contract-2"})
    payload = response.json()

    assert response.status_code == 200
    assert payload["justpaid_writeback_supported"] is False
    assert any("Direct JustPaid write-back is not enabled" in note for note in payload["execution_notes"])
