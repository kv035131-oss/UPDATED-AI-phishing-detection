// DOM Elements
const textInput = document.getElementById('email-body-input');
const charCount = document.getElementById('char-count');
const btnScan = document.getElementById('btn-scan');
const healthIndicator = document.getElementById('health-indicator');
const healthText = document.getElementById('health-text');

// Result elements
const resPlaceholder = document.getElementById('res-placeholder');
const resLoading = document.getElementById('res-loading');
const resSuccess = document.getElementById('res-success');
const verdictBadge = document.getElementById('verdict-badge');
const verdictGauge = document.getElementById('verdict-gauge');
const gaugeLabel = document.getElementById('gauge-label');
const verdictDesc = document.getElementById('verdict-desc');

// Metrics elements
const metricUrlsCount = document.getElementById('metric-urls-count');
const metricDomainLen = document.getElementById('metric-domain-len');
const metricNlpRisk = document.getElementById('metric-nlp-risk');
const urlsListSection = document.getElementById('urls-list-section');
const urlsListContainer = document.getElementById('urls-list-container');
const cleanedTextContainer = document.getElementById('cleaned-text-container');

// Training Elements
const dropzone = document.getElementById('dropzone');
const dropzoneContent = dropzone.querySelector('.dropzone-content');
const fileInfoContainer = document.getElementById('file-info-container');
const selectedFileName = document.getElementById('selected-file-name');
const selectedFileSize = document.getElementById('selected-file-size');
const csvFileInput = document.getElementById('csv-file-input');
const btnTrain = document.getElementById('btn-train');
const trainFeedback = document.getElementById('train-feedback');
const trainSpinner = document.getElementById('train-spinner');
const trainSuccessIcon = document.getElementById('train-success-icon');
const trainFeedbackText = document.getElementById('train-feedback-text');

// App state
let selectedFile = null;

// Initialize & Health Check
document.addEventListener('DOMContentLoaded', () => {
  checkApiHealth();
  
  // Characters count listener
  textInput.addEventListener('input', () => {
    const len = textInput.value.length;
    charCount.textContent = len.toLocaleString();
  });
  
  // Drag and drop event listeners
  setupDragAndDrop();
});

// Check Health of Flask API
async function checkApiHealth() {
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = await res.json();
      setApiStatus(true, data.model_loaded ? 'Model Ready' : 'No Model Loaded');
    } else {
      setApiStatus(false, 'API Error');
    }
  } catch (error) {
    setApiStatus(false, 'API Offline');
  }
}

function setApiStatus(isOnline, text) {
  if (isOnline) {
    healthIndicator.className = 'status-indicator online';
    healthText.textContent = text;
  } else {
    healthIndicator.className = 'status-indicator offline';
    healthText.textContent = text;
  }
}

// Switch panels/tabs
function switchTab(tabName) {
  // Tabs active state
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
  document.getElementById(`tab-${tabName}`).classList.add('active');
  
  // Panels active state
  document.querySelectorAll('.panel-section').forEach(panel => panel.classList.remove('active'));
  document.getElementById(`panel-${tabName}`).classList.add('active');
}

// Clear scanning fields
function clearInput() {
  textInput.value = '';
  charCount.textContent = '0';
  
  // Reset results card to placeholder
  resPlaceholder.classList.remove('hidden');
  resLoading.classList.add('hidden');
  resSuccess.classList.add('hidden');
  document.getElementById('result-container').className = 'glass-card result-card placeholder-state';
}

// Analyze Email request
async function performScan() {
  const emailText = textInput.value.trim();
  if (!emailText) {
    alert('Please enter some email content to analyze.');
    return;
  }
  
  // Switch to loading state
  resPlaceholder.classList.add('hidden');
  resSuccess.classList.add('hidden');
  resLoading.classList.remove('hidden');
  document.getElementById('result-container').className = 'glass-card result-card loading-state';
  
  try {
    const response = await fetch('/api/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email_body: emailText })
    });
    
    if (!response.ok) {
      throw new Error(`API returned error status ${response.status}`);
    }
    
    const result = await response.json();
    renderScanResult(result);
    
  } catch (error) {
    console.error('Scan error:', error);
    // Return to placeholder or show error
    resLoading.classList.add('hidden');
    resPlaceholder.classList.remove('hidden');
    document.getElementById('result-container').className = 'glass-card result-card error-state';
    alert('An error occurred during analysis: ' + error.message);
  }
}

// Render prediction data
function renderScanResult(data) {
  resLoading.classList.add('hidden');
  resSuccess.classList.remove('hidden');
  document.getElementById('result-container').className = 'glass-card result-card success-state';
  
  const isPhishing = data.prediction === 'Phishing';
  
  // Set Verdict Badge
  if (isPhishing) {
    verdictBadge.className = 'verdict-badge phishing';
    verdictBadge.innerHTML = '<i class="fa-solid fa-circle-exclamation"></i> PHISHING';
    
    // Gauge style
    verdictGauge.className = 'verdict-gauge phishing-gauge';
    verdictGauge.style.setProperty('--score-pct', '100%');
    gaugeLabel.textContent = 'HIGH RISK';
    
    verdictDesc.textContent = 'This email contains language patterns, urgent requests, or metadata highly characteristic of phishing campaigns. Do not click links or share details.';
    metricNlpRisk.textContent = 'HIGH';
    metricNlpRisk.style.color = 'var(--color-phishing)';
  } else {
    verdictBadge.className = 'verdict-badge safe';
    verdictBadge.innerHTML = '<i class="fa-solid fa-circle-check"></i> SECURE';
    
    // Gauge style
    verdictGauge.className = 'verdict-gauge safe-gauge';
    verdictGauge.style.setProperty('--score-pct', '100%');
    gaugeLabel.textContent = 'SAFE';
    
    verdictDesc.textContent = 'No critical threat signatures were detected. The tone and syntax look safe. However, always exercise caution with unexpected senders.';
    metricNlpRisk.textContent = 'LOW';
    metricNlpRisk.style.color = 'var(--color-safe)';
  }
  
  // Cleaned text tokens
  cleanedTextContainer.textContent = data.cleaned_body || '[Empty email body]';
  
  // URLs count
  const urlsCount = data.urls ? data.urls.length : 0;
  metricUrlsCount.textContent = urlsCount;
  
  // Domain lengths
  let avgDomainLen = 0;
  if (urlsCount > 0) {
    const totalLen = data.urls.reduce((sum, item) => sum + item.domain_len, 0);
    avgDomainLen = Math.round(totalLen / urlsCount);
  }
  metricDomainLen.textContent = avgDomainLen;
  
  // URL items list rendering
  if (urlsCount > 0) {
    urlsListSection.classList.remove('hidden');
    urlsListContainer.innerHTML = '';
    
    data.urls.forEach(item => {
      const urlDiv = document.createElement('div');
      urlDiv.className = 'url-item';
      
      const statusClass = (item.status_code >= 200 && item.status_code < 400) ? 'status-ok' : 'status-error';
      const statusLabel = item.status_code > 0 ? `HTTP ${item.status_code}` : 'OFFLINE';
      
      urlDiv.innerHTML = `
        <span class="url-path" title="${item.url}">${item.domain}${item.url.substring(item.url.indexOf(item.domain) + item.domain.length)}</span>
        <span class="url-status ${statusClass}">${statusLabel}</span>
      `;
      urlsListContainer.appendChild(urlDiv);
    });
  } else {
    urlsListSection.classList.add('hidden');
  }
}

// Drag & Drop Setup
function setupDragAndDrop() {
  ['dragenter', 'dragover'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      dropzone.classList.add('hover');
    }, false);
  });
  
  ['dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      dropzone.classList.remove('hover');
    }, false);
  });
  
  dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length > 0 && files[0].name.endsWith('.csv')) {
      setSelectedFile(files[0]);
    } else {
      alert('Please upload a valid CSV file.');
    }
  });
}

function triggerFileInput() {
  if (!selectedFile) {
    csvFileInput.click();
  }
}

function handleFileSelect(event) {
  const files = event.target.files;
  if (files.length > 0) {
    setSelectedFile(files[0]);
  }
}

function setSelectedFile(file) {
  selectedFile = file;
  
  // Update Dropzone View
  dropzoneContent.classList.add('hidden');
  fileInfoContainer.classList.remove('hidden');
  
  selectedFileName.textContent = file.name;
  selectedFileSize.textContent = formatBytes(file.size);
  
  // Enable Train Button
  btnTrain.removeAttribute('disabled');
}

function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function resetTrainingForm() {
  selectedFile = null;
  csvFileInput.value = '';
  
  dropzoneContent.classList.remove('hidden');
  fileInfoContainer.classList.add('hidden');
  
  btnTrain.setAttribute('disabled', 'true');
  trainFeedback.classList.add('hidden');
}

// Submit training dataset
async function startTraining() {
  if (!selectedFile) return;
  
  btnTrain.setAttribute('disabled', 'true');
  trainFeedback.classList.remove('hidden');
  trainSpinner.classList.remove('hidden');
  trainSuccessIcon.classList.add('hidden');
  trainFeedbackText.textContent = 'Uploading dataset and training model...';
  
  const formData = new FormData();
  formData.append('file', selectedFile);
  
  try {
    const response = await fetch('/api/train', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Training failed');
    }
    
    // Success State
    trainSpinner.classList.add('hidden');
    trainSuccessIcon.classList.remove('hidden');
    trainFeedbackText.textContent = 'Model retrained successfully!';
    
    // Check Health to refresh status
    checkApiHealth();
    
  } catch (error) {
    console.error('Training failed:', error);
    trainSpinner.classList.add('hidden');
    trainFeedbackText.textContent = 'Error: ' + error.message;
    trainFeedbackText.style.color = 'var(--color-phishing)';
    btnTrain.removeAttribute('disabled');
  }
}
