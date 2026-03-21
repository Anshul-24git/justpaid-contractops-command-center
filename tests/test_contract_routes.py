def test_list_contracts_returns_normalized_response(client, override_justpaid_client):
    override_justpaid_client(
        payload_contracts=[
            {
                "uuid": "contract-1",
                "title": "Master Services Agreement",
                "customer": {"uuid": "cust-1", "name": "Acme Corp"},
                "contract_status": "Accepted",
                "contract_amount": "120000.00",
                "is_evergreen": True,
            }
        ]
    )

    response = client.get("/contracts")
    payload = response.json()

    assert response.status_code == 200
    assert payload["count"] == 1
    assert payload["items"][0]["uuid"] == "contract-1"
    assert payload["items"][0]["customer_name"] == "Acme Corp"
    assert payload["items"][0]["contract_amount"] == 120000.0


def test_get_contract_returns_normalized_detail(client, override_justpaid_client):
    override_justpaid_client(
        payload_detail={
            "uuid": "contract-2",
            "title": "Order Form",
            "customer": "Beta LLC",
            "payment_terms": "net_30",
            "preferred_invoice_day": "15",
        }
    )

    response = client.get("/contracts/contract-2")
    payload = response.json()

    assert response.status_code == 200
    assert payload["uuid"] == "contract-2"
    assert payload["customer_name"] == "Beta LLC"
    assert payload["preferred_invoice_day"] == 15
