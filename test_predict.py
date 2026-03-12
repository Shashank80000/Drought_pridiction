#!/usr/bin/env python3
import requests
import json

# Test 1: Prediction with LOW mean (low groundwater = more drought risk)
payload1 = {
    "input": {
        "mean": 30.0,
        "month": 6,
        "source": "GLDAS_Recent",
        "ADM2_NAME": "Aurangabad",
        "region": "Marathwada"
    }
}

# Test 2: Prediction with HIGH mean (high groundwater = less drought risk)
payload2 = {
    "input": {
        "mean": 200.0,
        "month": 6,
        "source": "GLDAS_Recent",
        "ADM2_NAME": "Aurangabad",
        "region": "Marathwada"
    }
}

print("=" * 60)
print("TEST 1: LOW groundwater (mean=30)")
print("=" * 60)
try:
    r1 = requests.post("http://localhost:8010/api/predict", json=payload1, timeout=5)
    if r1.status_code == 200:
        result1 = r1.json()
        print(f"✅ Status: {r1.status_code}")
        print(f"   Drought Score: {result1.get('drought_score')}")
        print(f"   Confidence: {result1.get('confidence')}")
        print(f"   Risk Level: {result1.get('risk_level')}")
    else:
        print(f"❌ Error: {r1.status_code}")
        print(f"   {r1.text}")
except Exception as e:
    print(f"❌ Failed: {e}")

print("\n" + "=" * 60)
print("TEST 2: HIGH groundwater (mean=200)")
print("=" * 60)
try:
    r2 = requests.post("http://localhost:8010/api/predict", json=payload2, timeout=5)
    if r2.status_code == 200:
        result2 = r2.json()
        print(f"✅ Status: {r2.status_code}")
        print(f"   Drought Score: {result2.get('drought_score')}")
        print(f"   Confidence: {result2.get('confidence')}")
        print(f"   Risk Level: {result2.get('risk_level')}")
    else:
        print(f"❌ Error: {r2.status_code}")
        print(f"   {r2.text}")
except Exception as e:
    print(f"❌ Failed: {e}")

print("\n" + "=" * 60)
if 'result1' in locals() and 'result2' in locals():
    score1 = result1.get('drought_score')
    score2 = result2.get('drought_score')
    if score1 == score2:
        print("⚠️  PROBLEM: Same drought score for different inputs!")
        print(f"   Both returned: {score1}")
    else:
        print("✅ GOOD: Different scores for different inputs")
        print(f"   Low mean (30): {score1}")
        print(f"   High mean (200): {score2}")
print("=" * 60)
