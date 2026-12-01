"""
Makes realistic sample failed payments so you can test the Import button yourself.
    python3 scripts/make_sample_data.py          -> public/samples/sample-failed-payments.{csv,xlsx,sql}
Dates are relative to today (most within the last 3 weeks, three older than 30 days on purpose,
so you can see the "too old, never retried" rule working). Re-run it before testing so nothing is stale.
Everything here is made up. No real customer data.
"""
import csv, random, datetime as dt, os

random.seed(7)
now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)

# (decline_code, decline_message, weight)
CASES = [
    ("insufficient_funds", "Insufficient funds in account", 9),
    ("bank_temporarily_unavailable", "Issuing bank is temporarily unavailable", 4),
    ("issuer_timeout", "Request to issuer timed out", 3),
    ("card_expired", "Card has expired", 5),
    ("account_closed", "Account closed", 2),
    ("card_reported_lost_or_stolen", "Card reported lost or stolen", 1),
    ("invalid_card", "Invalid card number", 2),
    ("authentication_timeout", "Customer did not complete authentication in time", 3),
    ("otp_not_entered", "OTP not entered", 3),
    ("three_ds_failed", "3D Secure verification failed", 3),
    ("suspected_fraud", "Suspected fraud, blocked by issuer", 2),
    ("issuer_risk_block", "Blocked by issuer risk rules", 1),
    # codes our rule table does NOT know, so the own model has to decide from the message:
    ("05", "Do Not Honor", 4),
    ("51", "Insufficient Funds", 2),
    ("BAD_REQUEST_ERROR:payment_failed", "Payment processing failed because of insufficient balance", 2),
    ("GATEWAY_ERROR:payment_timed_out", "Gateway did not respond in time, please try again", 2),
    ("54", "Expired card", 1),
    ("62", "Restricted card", 1),
    ("N7", "CVV2 failure", 1),
    ("custom_1", "Customer's bank asked for additional verification", 1),
    ("???", "Something went wrong", 1),  # deliberately vague: should go to human review
]
AMOUNTS = [199, 299, 499, 499, 699, 999, 999, 1499, 1999, 2499, 4999, 9999]
PLANS = ["plan_starter", "plan_growth", "plan_pro"]

rows = []
codes = [c for c in CASES for _ in range(c[2])]
for i in range(60):
    code, msg, _ = random.choice(codes)
    old = i >= 57
    days = random.randint(35, 60) if old else random.choice([0, 0, 1, 1, 2, 3, 5, 7, 10, 14, 18, 21])
    when = now - dt.timedelta(days=days, hours=random.randint(0, 20), minutes=random.randint(0, 59))
    rows.append({
        "transaction_id": f"pay_demo{i+1:04d}",
        "customer_id": f"cust_demo{random.randint(1, 40):03d}",
        "subscription_id": f"sub_demo{random.randint(1, 45):03d}",
        "amount": random.choice(AMOUNTS),
        "decline_code": code,
        "decline_message": msg,
        "failed_at": when.strftime("%Y-%m-%dT%H:%M:%SZ"),
    })

os.makedirs("public/samples", exist_ok=True)
cols = list(rows[0].keys())
with open("public/samples/sample-failed-payments.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(rows)

try:
    import openpyxl
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "failed_payments"
    ws.append(cols)
    for r in rows: ws.append([r[c] for c in cols])
    wb.save("public/samples/sample-failed-payments.xlsx")
except ImportError:
    print("openpyxl missing, skipped .xlsx (pip install openpyxl)")

q = lambda s: "'" + str(s).replace("'", "''") + "'"
with open("public/samples/sample-failed-payments.sql", "w") as f:
    f.write("-- Sample failed payments. Recoverly reads these INSERT lines and never runs them.\n")
    for r in rows:
        f.write(f"INSERT INTO failed_payments ({', '.join(cols)}) VALUES ({q(r['transaction_id'])}, {q(r['customer_id'])}, {q(r['subscription_id'])}, {r['amount']}, {q(r['decline_code'])}, {q(r['decline_message'])}, {q(r['failed_at'])});\n")
print(f"wrote {len(rows)} rows to public/samples/")
