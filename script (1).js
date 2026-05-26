// ==========================================
// 1. KONFIGURASI FIREBASE
// ==========================================
const firebaseConfig = {
    apiKey: "AIzaSyCY0DlMo5-z6TWtTLr9GdnmWWfNXetXJwM",
    authDomain: "kandang-broiler-idp.firebaseapp.com",
    databaseURL: "https://kandang-broiler-idp-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "kandang-broiler-idp",
    storageBucket: "kandang-broiler-idp.firebasestorage.app",
    messagingSenderId: "453346510388",
    appId: "1:453346510388:web:c44ad5199d234bfc2e2c61",
    measurementId: "G-PXLMFT19F9"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.database();

// ==========================================
// 2. VARIABEL GLOBAL UNTUK GRAFIK
// ==========================================
let suhuChartInstance = null;
let humChartInstance = null;

let dataLabels = [];
let dataSuhuNode1 = [];
let dataSuhuNode2 = [];
let dataHumNode1 = [];
let dataHumNode2 = [];
let dataTimestamps = []; // Untuk export dengan timestamp asli

const MAX_DATA_POINTS = 20;

// ==========================================
// 3. VARIABEL GLOBAL UNTUK EXPORT
// ==========================================
let fullDataHistory = []; // Menyimpan semua data untuk export

// ==========================================
// 4. LOGIKA LOGIN & AUTENTIKASI
// ==========================================
function login() {
    const email = document.getElementById("email").value;
    const pass = document.getElementById("password").value;
    const errorMsg = document.getElementById("login-error");
    const btn = document.getElementById("btnLogin");

    btn.innerHTML = "Memverifikasi...";
    
    auth.signInWithEmailAndPassword(email, pass)
        .then((userCredential) => {
            document.getElementById("login-screen").style.display = "none";
            document.getElementById("app-screen").style.display = "flex";
            btn.innerHTML = "Masuk ke Dashboard";
            
            inisialisasiGrafik();
            mulaiBacaDataRealtime();
            bacaPengaturan(); // Baca pengaturan saat login
        })
        .catch((error) => {
            errorMsg.innerText = "Gagal Login: Periksa Email atau Password!";
            btn.innerHTML = "Masuk ke Dashboard";
        });
}

function logout() {
    auth.signOut().then(() => {
        db.ref("Kandang").off();
        
        document.getElementById("app-screen").style.display = "none";
        document.getElementById("login-screen").style.display = "flex";
        document.getElementById("email").value = "";
        document.getElementById("password").value = "";
        
        // Reset data
        dataLabels = [];
        dataSuhuNode1 = [];
        dataSuhuNode2 = [];
        dataHumNode1 = [];
        dataHumNode2 = [];
        fullDataHistory = [];
    });
}

// ==========================================
// 5. LOGIKA NAVIGASI TAB
// ==========================================
function switchTab(tabName) {
    const menus = document.querySelectorAll('.menu');
    menus.forEach(m => m.classList.remove('active'));
    event.currentTarget.classList.add('active');

    document.querySelectorAll('.content-view').forEach(v => v.style.display = 'none');
    document.getElementById('view-' + tabName).style.display = 'block';

    const titleMap = { 
        'dashboard': 'Dashboard',
        'settings': 'Pengaturan Sistem',
        'export': 'Export Data',
        'about': 'About Us', 
        'contact': 'Contact' 
    };
    document.getElementById('page-title').innerText = titleMap[tabName];
    
    // Jika buka tab settings, refresh info sistem
    if (tabName === 'settings') {
        updateInfoSistem();
    }
}

// ==========================================
// 6. FITUR BARU: REMOTE TUNING SUHU TARGET
// ==========================================
function simpanSuhuTarget() {
    const suhuTarget = parseFloat(document.getElementById("suhuTarget").value);
    const statusEl = document.getElementById("statusSuhu");
    
    // Validasi input
    if (isNaN(suhuTarget) || suhuTarget < 20 || suhuTarget > 35) {
        statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Nilai suhu harus antara 20°C - 35°C';
        statusEl.className = 'setting-status error';
        return;
    }
    
    // Kirim ke Firebase
    db.ref("/Kandang/Pengaturan/Suhu_Target").set(suhuTarget)
        .then(() => {
            statusEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> Suhu target berhasil disimpan! Controller akan menyesuaikan dalam 3 detik.';
            statusEl.className = 'setting-status success';
            
            // Auto-hide status setelah 5 detik
            setTimeout(() => {
                statusEl.innerHTML = '';
                statusEl.className = 'setting-status';
            }, 5000);
        })
        .catch((error) => {
            statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal menyimpan: ' + error.message;
            statusEl.className = 'setting-status error';
        });
}

// ==========================================
// 7. FITUR BARU: TELEGRAM ALERT CONFIGURATION
// ==========================================
function simpanTelegram() {
    const token = document.getElementById("telegramToken").value.trim();
    const chatID = document.getElementById("telegramChatID").value.trim();
    const statusEl = document.getElementById("statusTelegram");
    
    // Validasi input
    if (token === "" || chatID === "") {
        statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Token dan Chat ID harus diisi!';
        statusEl.className = 'setting-status error';
        return;
    }
    
    // Kirim ke Firebase
    const updates = {
        "/Kandang/Pengaturan/Telegram_Token": token,
        "/Kandang/Pengaturan/Telegram_ChatID": chatID
    };
    
    db.ref().update(updates)
        .then(() => {
            statusEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> Konfigurasi Telegram berhasil disimpan! Controller akan menggunakan setting ini.';
            statusEl.className = 'setting-status success';
            
            setTimeout(() => {
                statusEl.innerHTML = '';
                statusEl.className = 'setting-status';
            }, 5000);
        })
        .catch((error) => {
            statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal menyimpan: ' + error.message;
            statusEl.className = 'setting-status error';
        });
}

function testTelegram() {
    const statusEl = document.getElementById("statusTelegram");
    
    // Baca token dan chat ID dari Firebase
    db.ref("/Kandang/Pengaturan").once("value")
        .then((snapshot) => {
            const pengaturan = snapshot.val();
            
            if (!pengaturan || pengaturan.Telegram_Token === "BELUM_DISET") {
                statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Telegram belum dikonfigurasi! Simpan token dan chat ID terlebih dahulu.';
                statusEl.className = 'setting-status error';
                return;
            }
            
            const token = pengaturan.Telegram_Token;
            const chatID = pengaturan.Telegram_ChatID;
            
            // Kirim test message via Telegram API
            const message = "🧪 TEST MESSAGE - VENTIRA SYSTEM\n\n" +
                          "✅ Konfigurasi Telegram berhasil!\n" +
                          "Sistem siap mengirim notifikasi otomatis.\n\n" +
                          "🕒 " + new Date().toLocaleString('id-ID');
            
            const url = `https://api.telegram.org/bot${token}/sendMessage?chat_id=${chatID}&text=${encodeURIComponent(message)}`;
            
            statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengirim pesan test...';
            statusEl.className = 'setting-status';
            
            fetch(url)
                .then(response => response.json())
                .then(data => {
                    if (data.ok) {
                        statusEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> Pesan test berhasil dikirim! Cek Telegram Anda.';
                        statusEl.className = 'setting-status success';
                    } else {
                        statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal: ' + data.description;
                        statusEl.className = 'setting-status error';
                    }
                })
                .catch(error => {
                    statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Error: ' + error.message;
                    statusEl.className = 'setting-status error';
                });
        });
}

// ==========================================
// 8. BACA PENGATURAN DARI FIREBASE
// ==========================================
function bacaPengaturan() {
    db.ref("/Kandang/Pengaturan").once("value")
        .then((snapshot) => {
            const pengaturan = snapshot.val();
            
            if (pengaturan) {
                // Update form input
                if (pengaturan.Suhu_Target) {
                    document.getElementById("suhuTarget").value = pengaturan.Suhu_Target;
                }
                
                if (pengaturan.Telegram_Token && pengaturan.Telegram_Token !== "BELUM_DISET") {
                    document.getElementById("telegramToken").value = pengaturan.Telegram_Token;
                }
                
                if (pengaturan.Telegram_ChatID && pengaturan.Telegram_ChatID !== "BELUM_DISET") {
                    document.getElementById("telegramChatID").value = pengaturan.Telegram_ChatID;
                }
            }
        });
}

// ==========================================
// 9. UPDATE INFO SISTEM (Real-time)
// ==========================================
function updateInfoSistem() {
    db.ref("/Kandang/Sistem_Kontrol").on("value", (snapshot) => {
        const kontrol = snapshot.val();
        
        if (kontrol) {
            document.getElementById("infoSuhuTarget").innerText = 
                (kontrol.Suhu_Target_Aktif || 28.0).toFixed(1) + "°C";
            
            document.getElementById("infoKipas").innerText = 
                (kontrol.Kipas_PWM || 0) + " / 255";
            
            document.getElementById("infoPemanas").innerText = 
                kontrol.Lampu_Pemanas || "OFF";
        }
    });
    
    db.ref("/Kandang/Pengaturan/Telegram_Token").once("value", (snapshot) => {
        const token = snapshot.val();
        const statusEl = document.getElementById("infoTelegram");
        
        if (token && token !== "BELUM_DISET") {
            statusEl.innerText = "Aktif ✓";
            statusEl.style.color = "#deff9a";
        } else {
            statusEl.innerText = "Belum Dikonfigurasi";
            statusEl.style.color = "#ff5555";
        }
    });
}

// ==========================================
// 10. FITUR BARU: EXPORT DATA KE EXCEL
// ==========================================
function exportData() {
    const startDate = document.getElementById("startDate").value;
    const endDate = document.getElementById("endDate").value;
    const statusEl = document.getElementById("exportStatus");
    
    if (!startDate || !endDate) {
        statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Pilih tanggal mulai dan akhir terlebih dahulu!';
        statusEl.className = 'export-status error';
        return;
    }
    
    statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mengambil data dari Firebase...';
    statusEl.className = 'export-status';
    
    // Ambil semua data dari Firebase (simplified - dalam produksi gunakan query range)
    db.ref("/Kandang").once("value")
        .then((snapshot) => {
            const allData = snapshot.val();
            
            // Proses data untuk export
            generateExcelFile(allData, startDate, endDate);
            
            statusEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> File Excel berhasil diunduh!';
            statusEl.className = 'export-status success';
            
            setTimeout(() => {
                statusEl.innerHTML = '';
                statusEl.className = 'export-status';
            }, 3000);
        })
        .catch((error) => {
            statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Gagal mengambil data: ' + error.message;
            statusEl.className = 'export-status error';
        });
}

function exportCurrentSession() {
    const statusEl = document.getElementById("exportStatus");
    
    if (fullDataHistory.length === 0) {
        statusEl.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Belum ada data sesi saat ini. Tunggu beberapa saat.';
        statusEl.className = 'export-status error';
        return;
    }
    
    generateExcelFromCurrentSession();
    
    statusEl.innerHTML = '<i class="fa-solid fa-circle-check"></i> Data sesi saat ini berhasil diunduh!';
    statusEl.className = 'export-status success';
    
    setTimeout(() => {
        statusEl.innerHTML = '';
        statusEl.className = 'export-status';
    }, 3000);
}

function generateExcelFile(data, startDate, endDate) {
    const exportSuhu = document.getElementById("exportSuhu").checked;
    const exportKelembapan = document.getElementById("exportKelembapan").checked;
    const exportAktuator = document.getElementById("exportAktuator").checked;
    
    // Buat workbook
    const wb = XLSX.utils.book_new();
    
    // Sheet 1: Node 1 (Inlet)
    if (data.Node_1) {
        const sheetData = [
            ["VENTIRA - Data Node 1 (Inlet)"],
            ["Periode: " + startDate + " sampai " + endDate],
            [],
            ["No", "Timestamp", "Suhu (°C)", "Kelembapan (%RH)"]
        ];
        
        // Tambahkan data rows (untuk demo, kita gunakan data saat ini)
        fullDataHistory.forEach((item, index) => {
            const row = [
                index + 1,
                item.timestamp,
            ];
            
            if (exportSuhu) row.push(item.suhu1);
            if (exportKelembapan) row.push(item.hum1);
            
            sheetData.push(row);
        });
        
        const ws1 = XLSX.utils.aoa_to_sheet(sheetData);
        XLSX.utils.book_append_sheet(wb, ws1, "Node 1 Inlet");
    }
    
    // Sheet 2: Node 2 (Tengah)
    if (data.Node_2) {
        const sheetData = [
            ["VENTIRA - Data Node 2 (Tengah)"],
            ["Periode: " + startDate + " sampai " + endDate],
            [],
            ["No", "Timestamp", "Suhu (°C)", "Kelembapan (%RH)"]
        ];
        
        fullDataHistory.forEach((item, index) => {
            const row = [
                index + 1,
                item.timestamp,
            ];
            
            if (exportSuhu) row.push(item.suhu2);
            if (exportKelembapan) row.push(item.hum2);
            
            sheetData.push(row);
        });
        
        const ws2 = XLSX.utils.aoa_to_sheet(sheetData);
        XLSX.utils.book_append_sheet(wb, ws2, "Node 2 Tengah");
    }
    
    // Sheet 3: Status Aktuator
    if (exportAktuator && data.Sistem_Kontrol) {
        const sheetData = [
            ["VENTIRA - Status Sistem Kontrol"],
            ["Periode: " + startDate + " sampai " + endDate],
            [],
            ["No", "Timestamp", "PWM Kipas", "Status Pemanas", "Rata² Suhu (°C)"]
        ];
        
        fullDataHistory.forEach((item, index) => {
            sheetData.push([
                index + 1,
                item.timestamp,
                item.pwm_kipas || 0,
                item.status_pemanas || "N/A",
                item.avg_suhu || 0
            ]);
        });
        
        const ws3 = XLSX.utils.aoa_to_sheet(sheetData);
        XLSX.utils.book_append_sheet(wb, ws3, "Sistem Kontrol");
    }
    
    // Download file
    const filename = `Ventira_Data_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, filename);
}

function generateExcelFromCurrentSession() {
    const wb = XLSX.utils.book_new();
    
    // Sheet: Sesi Saat Ini
    const sheetData = [
        ["VENTIRA - Data Sesi Saat Ini (" + fullDataHistory.length + " data terakhir)"],
        ["Diunduh pada: " + new Date().toLocaleString('id-ID')],
        [],
        ["No", "Waktu", "Suhu N1 (°C)", "Hum N1 (%)", "Suhu N2 (°C)", "Hum N2 (%)"]
    ];
    
    fullDataHistory.forEach((item, index) => {
        sheetData.push([
            index + 1,
            item.timestamp,
            item.suhu1,
            item.hum1,
            item.suhu2,
            item.hum2
        ]);
    });
    
    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, "Sesi Saat Ini");
    
    const filename = `Ventira_Sesi_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, filename);
}

// ==========================================
// 11. PEMBACAAN DATA REAL-TIME DARI FIREBASE
// ==========================================
function mulaiBacaDataRealtime() {
    db.ref("Kandang/Node_1").on("value", (snapshot) => {
        const data = snapshot.val();
        if(data && data.Suhu !== undefined && data.Kelembapan !== undefined) {
            updateGauge("suhuN1Value", "needleSuhu1", data.Suhu, 
                       "humN1Value", "humN1Needle", data.Kelembapan);
        }
    });

    db.ref("Kandang/Node_2").on("value", (snapshot) => {
        const data = snapshot.val();
        if(data && data.Suhu !== undefined && data.Kelembapan !== undefined) {
            updateGauge("suhuN2Value", "needleSuhu2", data.Suhu, 
                       "humN2Value", "humN2Needle", data.Kelembapan);
        }
    });
    
    db.ref("Kandang").on("value", (snapshot) => {
        const data = snapshot.val();
        if(data && data.Node_1 && data.Node_2) {
            updateGrafik(data.Node_1, data.Node_2, data.Sistem_Kontrol);
        }
    });
}

// ==========================================
// 12. UPDATE GAUGE
// ==========================================
function updateGauge(idTeksSuhu, idJarumSuhu, valSuhu, idTeksHum, idJarumHum, valHum) {
    if (valSuhu !== undefined && !isNaN(valSuhu)) {
        document.getElementById(idTeksSuhu).innerText = valSuhu.toFixed(1) + "°C";
    }
    
    if (valHum !== undefined && !isNaN(valHum)) {
        document.getElementById(idTeksHum).innerText = valHum.toFixed(1) + "%";
    }

    let sudutSuhu = (valSuhu / 50) * 180 - 90;
    let sudutHum = (valHum / 100) * 180 - 90;

    if(sudutSuhu > 90) sudutSuhu = 90;
    if(sudutSuhu < -90) sudutSuhu = -90;
    if(sudutHum > 90) sudutHum = 90;
    if(sudutHum < -90) sudutHum = -90;

    const jarumSuhu = document.getElementById(idJarumSuhu);
    const jarumHum = document.getElementById(idJarumHum);
    
    if (jarumSuhu) {
        jarumSuhu.style.transform = `translateX(-50%) rotate(${sudutSuhu}deg)`;
    }
    
    if (jarumHum) {
        jarumHum.style.transform = `translateX(-50%) rotate(${sudutHum}deg)`;
    }
}

// ==========================================
// 13. INISIALISASI GRAFIK
// ==========================================
function inisialisasiGrafik() {
    Chart.defaults.color = '#aaaaaa';
    Chart.defaults.borderColor = '#333333';

    const ctxSuhu = document.getElementById("suhuChart");
    if (ctxSuhu) {
        suhuChartInstance = new Chart(ctxSuhu, {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    { 
                        label: 'Suhu Node 1 (Inlet)', 
                        data: [], 
                        borderColor: "#deff9a", 
                        backgroundColor: "rgba(222, 255, 154, 0.1)",
                        tension: 0.4,
                        fill: true
                    },
                    { 
                        label: 'Suhu Node 2 (Tengah)', 
                        data: [], 
                        borderColor: "#f5f5f5", 
                        backgroundColor: "rgba(245, 245, 245, 0.1)",
                        tension: 0.4,
                        fill: true
                    }
                ]
            },
            options: { 
                responsive: true, 
                maintainAspectRatio: false,
                animation: { duration: 750 },
                plugins: { 
                    legend: { display: true, labels: { color: '#aaaaaa' } },
                    title: {
                        display: true,
                        text: 'Grafik Suhu Real-time',
                        color: '#deff9a',
                        font: { size: 16, weight: 'bold' }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: false,
                        min: 20,
                        max: 40,
                        ticks: { callback: function(value) { return value + '°C'; } }
                    }
                }
            }
        });
    }

    const ctxHum = document.getElementById("humChart");
    if (ctxHum) {
        humChartInstance = new Chart(ctxHum, {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    { 
                        label: 'Kelembapan Node 1 (Inlet)', 
                        data: [], 
                        borderColor: "#deff9a", 
                        backgroundColor: "rgba(222, 255, 154, 0.1)",
                        tension: 0.4,
                        fill: true
                    },
                    { 
                        label: 'Kelembapan Node 2 (Tengah)', 
                        data: [], 
                        borderColor: "#f5f5f5", 
                        backgroundColor: "rgba(245, 245, 245, 0.1)",
                        tension: 0.4,
                        fill: true
                    }
                ]
            },
            options: { 
                responsive: true, 
                maintainAspectRatio: false,
                animation: { duration: 750 },
                plugins: { 
                    legend: { display: true, labels: { color: '#aaaaaa' } },
                    title: {
                        display: true,
                        text: 'Grafik Kelembapan Real-time',
                        color: '#deff9a',
                        font: { size: 16, weight: 'bold' }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: false,
                        min: 40,
                        max: 100,
                        ticks: { callback: function(value) { return value + '%'; } }
                    }
                }
            }
        });
    }
}

// ==========================================
// 14. UPDATE GRAFIK
// ==========================================
function updateGrafik(node1Data, node2Data, kontrolData) {
    if (!node1Data || !node2Data) return;
    if (node1Data.Suhu === undefined || node2Data.Suhu === undefined) return;
    
    const now = new Date();
    const timeLabel = now.getHours().toString().padStart(2, '0') + ':' + 
                     now.getMinutes().toString().padStart(2, '0') + ':' +
                     now.getSeconds().toString().padStart(2, '0');
    
    dataLabels.push(timeLabel);
    dataSuhuNode1.push(node1Data.Suhu);
    dataSuhuNode2.push(node2Data.Suhu);
    dataHumNode1.push(node1Data.Kelembapan);
    dataHumNode2.push(node2Data.Kelembapan);
    dataTimestamps.push(now.toLocaleString('id-ID'));
    
    // Simpan ke history untuk export
    fullDataHistory.push({
        timestamp: now.toLocaleString('id-ID'),
        suhu1: node1Data.Suhu,
        hum1: node1Data.Kelembapan,
        suhu2: node2Data.Suhu,
        hum2: node2Data.Kelembapan,
        pwm_kipas: kontrolData ? kontrolData.Kipas_PWM : 0,
        status_pemanas: kontrolData ? kontrolData.Lampu_Pemanas : "N/A",
        avg_suhu: kontrolData ? kontrolData.Rata_Rata_Suhu : 0
    });
    
    if (dataLabels.length > MAX_DATA_POINTS) {
        dataLabels.shift();
        dataSuhuNode1.shift();
        dataSuhuNode2.shift();
        dataHumNode1.shift();
        dataHumNode2.shift();
        dataTimestamps.shift();
    }
    
    if (suhuChartInstance) {
        suhuChartInstance.data.labels = dataLabels;
        suhuChartInstance.data.datasets[0].data = dataSuhuNode1;
        suhuChartInstance.data.datasets[1].data = dataSuhuNode2;
        suhuChartInstance.update('none');
    }
    
    if (humChartInstance) {
        humChartInstance.data.labels = dataLabels;
        humChartInstance.data.datasets[0].data = dataHumNode1;
        humChartInstance.data.datasets[1].data = dataHumNode2;
        humChartInstance.update('none');
    }
}

// ==========================================
// 15. AUTO-LOGIN
// ==========================================
auth.onAuthStateChanged((user) => {
    if (user) {
        document.getElementById("login-screen").style.display = "none";
        document.getElementById("app-screen").style.display = "flex";
        
        inisialisasiGrafik();
        mulaiBacaDataRealtime();
        bacaPengaturan();
    }
});

// ==========================================
// 16. SET TANGGAL DEFAULT UNTUK EXPORT
// ==========================================
window.addEventListener('DOMContentLoaded', () => {
    const today = new Date().toISOString().split('T')[0];
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    
    if (document.getElementById("startDate")) {
        document.getElementById("startDate").value = weekAgo;
        document.getElementById("endDate").value = today;
    }
});
