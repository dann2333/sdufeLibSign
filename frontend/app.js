const QR_TYPES = [
    {
        type: "1",
        label: "签到",
        qrElementId: "qrcode-check-in",
        urlElementId: "target-url-check-in",
    },
    {
        type: "2",
        label: "暂离",
        qrElementId: "qrcode-temporary-leave",
        urlElementId: "target-url-temporary-leave",
    },
    {
        type: "3",
        label: "签离",
        qrElementId: "qrcode-sign-out",
        urlElementId: "target-url-sign-out",
    },
];
const DEFAULT_TARGET_URL_TEMPLATE = "http://www.skalibrary.net/wx/scancheck?school=sdufe&type={type}&t={token}";
const STORAGE_KEYS = {
    backendBaseUrl: "sdufe-lib-sign-backend-base-url",
    targetUrlTemplate: "sdufe-lib-sign-target-url-template",
};

function getDefaultBackendBaseUrl() {
    if (window.location.protocol === "file:") {
        return "http://127.0.0.1:8000";
    }

    return window.location.origin;
}

function readStoredValue(key, fallbackValue) {
    try {
        return window.localStorage.getItem(key) || fallbackValue;
    } catch {
        return fallbackValue;
    }
}

function persistValue(key, value) {
    try {
        window.localStorage.setItem(key, value);
    } catch {
        return;
    }
}

function sanitizeBackendBaseUrl(value) {
    const sanitizedValue = String(value || "").trim().replace(/\/$/, "");
    return sanitizedValue || getDefaultBackendBaseUrl();
}

function upgradeTargetUrlTemplate(value) {
    const trimmedValue = String(value || "").trim();
    if (!trimmedValue) {
        return DEFAULT_TARGET_URL_TEMPLATE;
    }

    if (trimmedValue.includes("{type}")) {
        return trimmedValue;
    }

    if (trimmedValue.includes("type=1")) {
        return trimmedValue.replace("type=1", "type={type}");
    }

    return trimmedValue;
}

function sanitizeTargetUrlTemplate(value) {
    return upgradeTargetUrlTemplate(value);
}

function validateTargetUrlTemplate(template) {
    if (!template.includes("{token}")) {
        throw new Error("二维码链接模板必须包含 {token}。");
    }

    if (!template.includes("{type}")) {
        throw new Error("二维码链接模板必须包含 {type}。");
    }
}

const appConfig = {
    backendBaseUrl: sanitizeBackendBaseUrl(
        readStoredValue(STORAGE_KEYS.backendBaseUrl, getDefaultBackendBaseUrl()),
    ),
    targetUrlTemplate: sanitizeTargetUrlTemplate(
        readStoredValue(STORAGE_KEYS.targetUrlTemplate, DEFAULT_TARGET_URL_TEMPLATE),
    ),
};

const elements = {
    status: document.getElementById("status"),
    token: document.getElementById("token"),
    updatedAt: document.getElementById("updated-at"),
    refreshButton: document.getElementById("refresh-button"),
    copyButton: document.getElementById("copy-button"),
    settingsForm: document.getElementById("settings-form"),
    targetTemplateInput: document.getElementById("target-template"),
    backendBaseUrlInput: document.getElementById("backend-base-url"),
    resetSettingsButton: document.getElementById("reset-settings-button"),
};

const qrViews = QR_TYPES.map((item) => ({
    ...item,
    qrContainer: document.getElementById(item.qrElementId),
    urlOutput: document.getElementById(item.urlElementId),
}));

let qrCodeInstances = new Map();
let latestToken = "";
let latestTargetUrls = new Map();

try {
    validateTargetUrlTemplate(appConfig.targetUrlTemplate);
} catch {
    appConfig.targetUrlTemplate = DEFAULT_TARGET_URL_TEMPLATE;
    persistValue(STORAGE_KEYS.targetUrlTemplate, appConfig.targetUrlTemplate);
}

function setStatus(message, isError = false) {
    elements.status.textContent = message;
    elements.status.style.color = isError ? "#a13418" : "";
}

function buildTargetUrl(token, type) {
    validateTargetUrlTemplate(appConfig.targetUrlTemplate);
    return appConfig.targetUrlTemplate
        .replaceAll("{token}", encodeURIComponent(token))
        .replaceAll("{type}", encodeURIComponent(type));
}

function renderQrCode(view, targetUrl) {
    const qrCodeInstance = qrCodeInstances.get(view.type);
    if (!qrCodeInstance) {
        qrCodeInstances.set(view.type, new QRCode(view.qrContainer, {
            text: targetUrl,
            width: 180,
            height: 180,
            colorDark: "#24313c",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.M,
        }));
        return;
    }

    qrCodeInstance.clear();
    qrCodeInstance.makeCode(targetUrl);
}

function syncSettingsForm() {
    elements.targetTemplateInput.value = appConfig.targetUrlTemplate;
    elements.backendBaseUrlInput.value = appConfig.backendBaseUrl;
}

function rerenderLatestQr() {
    if (!latestToken) {
        return;
    }

    latestTargetUrls = new Map(
        QR_TYPES.map((item) => [item.type, buildTargetUrl(latestToken, item.type)]),
    );

    qrViews.forEach((view) => {
        const targetUrl = latestTargetUrls.get(view.type) || "";
        if (view.urlOutput) {
            view.urlOutput.textContent = targetUrl;
        }
        renderQrCode(view, targetUrl);
    });
}

function saveSettings() {
    const nextBackendBaseUrl = sanitizeBackendBaseUrl(elements.backendBaseUrlInput.value);
    const nextTargetUrlTemplate = sanitizeTargetUrlTemplate(elements.targetTemplateInput.value);

    validateTargetUrlTemplate(nextTargetUrlTemplate);

    appConfig.backendBaseUrl = nextBackendBaseUrl;
    appConfig.targetUrlTemplate = nextTargetUrlTemplate;

    persistValue(STORAGE_KEYS.backendBaseUrl, nextBackendBaseUrl);
    persistValue(STORAGE_KEYS.targetUrlTemplate, nextTargetUrlTemplate);
    syncSettingsForm();
    rerenderLatestQr();
}

window.devHelpers = {
    setBackendBaseUrl(nextBaseUrl) {
        appConfig.backendBaseUrl = sanitizeBackendBaseUrl(nextBaseUrl);
        persistValue(STORAGE_KEYS.backendBaseUrl, appConfig.backendBaseUrl);
        syncSettingsForm();
        return appConfig.backendBaseUrl;
    },
    setTargetUrlTemplate(nextTemplate) {
        const nextTargetUrlTemplate = sanitizeTargetUrlTemplate(nextTemplate);
        validateTargetUrlTemplate(nextTargetUrlTemplate);
        appConfig.targetUrlTemplate = nextTargetUrlTemplate;
        persistValue(STORAGE_KEYS.targetUrlTemplate, appConfig.targetUrlTemplate);
        syncSettingsForm();
        rerenderLatestQr();
        return appConfig.targetUrlTemplate;
    },
    previewTargetUrls(token = "demo-token") {
        return Object.fromEntries(
            QR_TYPES.map((item) => [item.label, buildTargetUrl(token, item.type)]),
        );
    },
};

async function loadQrData() {
    setStatus("正在加载最新 token...");
    elements.refreshButton.disabled = true;

    try {
        const response = await fetch(`${appConfig.backendBaseUrl}/api/qr-data`, {
            headers: { Accept: "application/json" },
        });

        if (!response.ok) {
            throw new Error(`后端请求失败，状态码 ${response.status}`);
        }

        const payload = await response.json();
        latestToken = payload.data;
        elements.token.textContent = payload.data;
        rerenderLatestQr();
        elements.updatedAt.textContent = new Date().toLocaleString("zh-CN");
        setStatus("二维码已刷新。");
    } catch (error) {
        setStatus(error.message || "加载二维码失败。", true);
    } finally {
        elements.refreshButton.disabled = false;
    }
}

function handleSettingsSubmit(event) {
    event.preventDefault();

    try {
        saveSettings();
        setStatus("前端设置已保存。");
    } catch (error) {
        setStatus(error.message || "保存前端设置失败。", true);
    }
}

function resetSettings() {
    try {
        appConfig.backendBaseUrl = getDefaultBackendBaseUrl();
        appConfig.targetUrlTemplate = DEFAULT_TARGET_URL_TEMPLATE;
        persistValue(STORAGE_KEYS.backendBaseUrl, appConfig.backendBaseUrl);
        persistValue(STORAGE_KEYS.targetUrlTemplate, appConfig.targetUrlTemplate);
        syncSettingsForm();
        rerenderLatestQr();
        setStatus("已恢复默认设置。");
    } catch (error) {
        setStatus(error.message || "恢复默认设置失败。", true);
    }
}

async function copyTargetUrl() {
    if (!latestTargetUrls.size) {
        setStatus("还没有可复制的链接，请先刷新二维码。", true);
        return;
    }

    try {
        const content = QR_TYPES.map((item) => `${item.label}：${latestTargetUrls.get(item.type) || ""}`).join("\n");
        await navigator.clipboard.writeText(content);
        setStatus("三种二维码链接都已复制到剪贴板。");
    } catch (error) {
        setStatus(error.message || "复制链接失败。", true);
    }
}

syncSettingsForm();

elements.settingsForm.addEventListener("submit", handleSettingsSubmit);
elements.refreshButton.addEventListener("click", loadQrData);
elements.copyButton.addEventListener("click", copyTargetUrl);
elements.resetSettingsButton.addEventListener("click", resetSettings);

loadQrData();
