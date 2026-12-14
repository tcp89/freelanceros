from flask import Flask, request, jsonify
from flask_cors import CORS
import os

app = Flask(__name__)
CORS(app)

@app.post("/api/ai/summarize")
def summarize():
    data = request.get_json(silent=True) or {}
    income = float(data.get("income", 0))
    expenses = float(data.get("expenses", 0))
    outstanding = float(data.get("outstanding", 0))
    net = income - expenses
    return jsonify({
        "provider": "template",
        "summary": f"Received income totals ${income:,.2f} against ${expenses:,.2f} in expenses, producing net income of ${net:,.2f}. Outstanding payments are ${outstanding:,.2f}.",
        "insights": [
            "Review overdue invoices and send reminders.",
            "Keep expenses below received income to preserve profit.",
            "Follow up with clients carrying the largest balances."
        ]
    })

@app.post("/api/ai/reminder")
def reminder():
    data = request.get_json(silent=True) or {}
    client = data.get("client", "Client")
    invoice = data.get("invoice", "your invoice")
    amount = float(data.get("amount", 0))
    due = data.get("dueDate", "")
    draft = f"Hi {client}, a friendly reminder that {invoice} for ${amount:,.2f} is outstanding" + (f" with a due date of {due}" if due else "") + ". Please let us know if you have any questions. Thank you!"
    return jsonify({"provider": "template", "draft": draft})

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("AI_PORT", "5000")), debug=True)
