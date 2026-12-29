"""Interactive local administration only. No network endpoint or default user."""
import getpass
import json
import os
import re
import subprocess
import sys
import warnings

if os.environ.get("NODE_ENV") != "production" or not sys.stdin.isatty():
    sys.exit("Use the production container's private interactive terminal.")
warnings.simplefilter("error", getpass.GetPassWarning)
email = input("Test email: ").strip().lower()
if len(email)>254 or not re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}", email):
    sys.exit("Invalid email.")
password = getpass.getpass("Choose a unique test password (16-128 characters): ")
if not 16 <= len(password) <= 128 or password != getpass.getpass("Repeat: "):
    sys.exit("Invalid length or mismatch.")
request = dict(action="register", session="", ip="console",
               data=dict(email=email,password=password))
result = subprocess.run([sys.executable,"-I","-X","utf8","store.py","local"],
    input=json.dumps(request),text=True,capture_output=True,timeout=25)
if result.returncode or json.loads(result.stdout)[0]!=202:
    sys.exit("Could not process request.")
print("Request processed. Existing accounts are never overwritten.")
