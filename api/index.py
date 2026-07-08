import os
import re
import sys
from urllib.parse import urlparse
import joblib
import numpy as np
import pandas as pd
import requests
from bs4 import BeautifulSoup
from flask import Flask, request, jsonify

# Configure NLTK stopwords directory for read-only/ephemeral serverless environment
import nltk
if os.environ.get('VERCEL'):
    nltk_data_dir = os.path.join('/tmp', 'nltk_data')
    if not os.path.exists(nltk_data_dir):
        os.makedirs(nltk_data_dir)
    nltk.data.path.append(nltk_data_dir)
    nltk.download('stopwords', download_dir=nltk_data_dir)
else:
    nltk.download('stopwords')

from nltk.corpus import stopwords
STOPWORDS = set(stopwords.words("english"))

app = Flask(__name__, static_folder="../public", static_url_path="")

# Locate the pre-trained model file
current_dir = os.path.dirname(os.path.abspath(__file__))
# Check if model is in current dir or in parent dir
model_path = os.path.join(current_dir, "phishing_model.pkl")
if not os.path.exists(model_path):
    model_path = os.path.join(current_dir, "..", "phishing_model.pkl")

# Helper function to load model
def load_model():
    try:
        if os.path.exists(model_path):
            return joblib.load(model_path)
    except Exception as e:
        print(f"Error loading model: {e}", file=sys.stderr)
    return None

def clean_email_body(email_body):
    # Removing non-alphabetic characters
    email_body = re.sub(r'[^a-zA-Z\s]', '', email_body)
    # Lowercasing and removing stopwords
    email_body = ' '.join([word.lower() for word in email_body.split() if word.lower() not in STOPWORDS])
    return email_body

def extract_url_features(email_body):
    urls = re.findall(r'(https?://[^\s]+)', email_body)
    features = []
    
    for url in urls:
        parsed_url = urlparse(url)
        domain_length = len(parsed_url.netloc)
        path_length = len(parsed_url.path)
        protocol = parsed_url.scheme
        
        features.append(domain_length)
        features.append(path_length)
        
        if protocol in ['http', 'https']:
            features.append(1)
        else:
            features.append(0)
        
        try:
            response = requests.get(url, timeout=2)
            features.append(response.status_code)
        except Exception:
            features.append(0)
    
    return np.mean([f for f in features if isinstance(f, (int, float))]) if features else 0

def analyze_urls(email_body):
    urls = re.findall(r'(https?://[^\s]+)', email_body)
    results = []
    
    for url in urls:
        parsed_url = urlparse(url)
        domain = parsed_url.netloc
        path = parsed_url.path
        protocol = parsed_url.scheme
        
        status_code = 0
        try:
            response = requests.get(url, timeout=2)
            status_code = response.status_code
        except Exception:
            status_code = 0
            
        results.append({
            "url": url,
            "domain": domain,
            "domain_len": len(domain),
            "path_len": len(path),
            "protocol": protocol,
            "status_code": status_code
        })
        
    return results

@app.route("/api/predict", methods=["POST"])
def predict():
    data = request.get_json()
    if not data or "email_body" not in data:
        return jsonify({"error": "Missing 'email_body' field"}), 400
    
    email_body = data["email_body"]
    
    # Load model
    model = load_model()
    if not model:
        return jsonify({"error": "Model not loaded or trained yet"}), 500
    
    cleaned_body = clean_email_body(email_body)
    url_details = analyze_urls(email_body)
    url_features_score = extract_url_features(email_body)
    
    # Prepare input for pipeline
    X_body = pd.Series([cleaned_body])
    
    # Predict using the trained model
    prediction = model.predict(X_body)
    result = 'Phishing' if prediction[0] == 1 else 'Safe'
    
    return jsonify({
        "prediction": result,
        "cleaned_body": cleaned_body,
        "url_features_score": float(url_features_score),
        "urls": url_details
    })

@app.route("/api/train", methods=["POST"])
def train():
    global model_path
    if 'file' not in request.files:
        return jsonify({"error": "No file uploaded"}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({"error": "No selected file"}), 400
        
    try:
        data = pd.read_csv(file)
        if 'email_body' not in data.columns or 'label' not in data.columns:
            return jsonify({"error": "CSV must contain 'email_body' and 'label' columns"}), 400
            
        from sklearn.feature_extraction.text import CountVectorizer
        from sklearn.naive_bayes import MultinomialNB
        from sklearn.pipeline import make_pipeline
        
        # Clean and process email bodies
        data['cleaned_body'] = data['email_body'].apply(clean_email_body)
        
        # Use CountVectorizer for email body
        body_vectorizer = CountVectorizer()
        model = make_pipeline(body_vectorizer, MultinomialNB())
        
        # Train
        model.fit(data['cleaned_body'], data['label'])
        
        # Save ephemerally to /tmp or the project dir
        save_path = model_path
        if os.environ.get('VERCEL'):
            # On Vercel, we can only write to /tmp
            save_path = os.path.join("/tmp", "phishing_model.pkl")
            # Update path for future requests in this container
            model_path = save_path
            
        joblib.dump(model, save_path)
        
        return jsonify({"success": True, "message": "Model trained successfully!"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/api/health", methods=["GET"])
def health():
    model_loaded = load_model() is not None
    return jsonify({
        "status": "healthy",
        "model_loaded": model_loaded,
        "environment": "Vercel" if os.environ.get('VERCEL') else "Local"
    })

# Serve root response if hit directly
@app.route("/", methods=["GET"])
def root():
    return app.send_static_file("index.html")

if __name__ == '__main__':
    app.run(debug=True, port=5000)
