 class AttendanceSystem {
  constructor() {
    this.studentsData = {};
    this.absenceRecords = this.loadFromLocalStorage("absenceRecords") || {};
    this.counselingList = this.loadFromLocalStorage("counselingList") || {};
    this.lastCleanDate = this.loadFromLocalStorage("lastCleanDate") || "";
    
    // Get or create device ID
    this.deviceId = localStorage.getItem('deviceId');
    if (!this.deviceId) {
      this.deviceId = 'device_' + Math.random().toString(36).substr(2, 9);
      localStorage.setItem('deviceId', this.deviceId);
    }

    // Sheet names with "copy of"
    this.classNames = {
      class1: "copy of اول ثانوي أ",
      class2: "copy of اول ثانوي ب",
      class3: "copy of اول ثانوي ج",
      class4: "copy of ثاني ثانوي أ",
      class5: "copy of ثاني ثانوي ب",
      class6: "copy of ثالث ثانوي أ",
      class7: "copy of ثالث ثانوي ب"
    };

    this.SPREADSHEET_ID = "1rwtmsRE5W0jhxk2XYgOhZpz4PW6v_tOMKaNXBdHeqQU";
    this.API_KEY = "AIzaSyBJlzAoARavcooShg3eId9FSHEXfnmpfTk";

    // Supabase Configuration
    this.supabaseUrl = 'https://fniczcagfvagockyzeeq.supabase.co';
    this.supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZuaWN6Y2FnZnZhZ29ja3l6ZWVxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU5ODIzMzMsImV4cCI6MjA4MTU1ODMzM30.157CgjeX6q8qGhB4DOifeP8SAx91QkpxxvPZNHSeHPY';
    
    // Initialize Supabase client
    this.supabase = supabase.createClient(this.supabaseUrl, this.supabaseKey);

    this.init();
  }

  async init() {
    this.bindEvents();
    this.loadClasses();
    this.showPage("absence");
    this.startAutoClean();
    this.cleanOldData();
    
    // Load data from Supabase
    await this.loadDataFromSupabase();
    
    // Set up real-time subscription
    this.setupRealtimeSubscription();
  }

  // Load data from Supabase
  async loadDataFromSupabase() {
    try {
      // Load absence records
      const { data: absenceData, error: absenceError } = await this.supabase
        .from('absence_records')
        .select('*')
        .order('created_at', { ascending: false });

      if (absenceError) throw absenceError;

      // Convert Supabase data to local format
      if (absenceData) {
        this.absenceRecords = {};
        absenceData.forEach(record => {
          const classId = record.class_id;
          const monthKey = record.month_key;
          const student = record.student_name;
          const date = record.absence_date;

          if (!this.absenceRecords[classId]) {
            this.absenceRecords[classId] = {};
          }
          if (!this.absenceRecords[classId][monthKey]) {
            this.absenceRecords[classId][monthKey] = {};
          }
          if (!this.absenceRecords[classId][monthKey][student]) {
            this.absenceRecords[classId][monthKey][student] = [];
          }
          if (!this.absenceRecords[classId][monthKey][student].includes(date)) {
            this.absenceRecords[classId][monthKey][student].push(date);
          }
        });
        
        this.saveToLocalStorage("absenceRecords", this.absenceRecords);
      }

      // Load counseling records
      const { data: counselingData, error: counselingError } = await this.supabase
        .from('counseling_records')
        .select('*');

      if (counselingError) throw counselingError;

      if (counselingData) {
        this.counselingList = {};
        counselingData.forEach(record => {
          const classId = record.class_id;
          if (!this.counselingList[classId]) {
            this.counselingList[classId] = {};
          }
          this.counselingList[classId][record.student_name] = {
            absenceCount: record.absence_count,
            dateAdded: record.date_added,
            class: record.class_display_name
          };
        });
        
        this.saveToLocalStorage("counselingList", this.counselingList);
      }

    } catch (error) {
      console.error("Error loading data from Supabase:", error);
    }
  }

  // Set up real-time subscription
  setupRealtimeSubscription() {
    // Subscribe to absence_records changes
    this.supabase
      .channel('absence-changes')
      .on('postgres_changes', 
        { 
          event: '*', 
          schema: 'public', 
          table: 'absence_records' 
        }, 
        async (payload) => {
          console.log('Change received in absence_records:', payload);
          await this.loadDataFromSupabase();
          
          // Refresh UI if admin or counseling page is active
          if (document.getElementById("admin-page").classList.contains("active")) {
            this.loadAdminDashboard();
          } else if (document.getElementById("counseling-page").classList.contains("active")) {
            this.loadCounselingDashboard();
          }
          
          this.showRealtimeNotification();
        }
      )
      .subscribe();
  }

  showRealtimeNotification() {
    const notification = document.createElement("div");
    notification.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #4CAF50;
      color: white;
      padding: 10px 20px;
      border-radius: 5px;
      z-index: 1000;
      box-shadow: 0 2px 5px rgba(0,0,0,0.2);
    `;
    notification.textContent = "🔄 تم تحديث البيانات تلقائياً";
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
      notification.remove();
    }, 3000);
  }

  bindEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const page = e.target.getAttribute("data-page");
        this.showPage(page);
      });
    });

    const classSelect = document.getElementById("classSelect");
    const absenceForm = document.getElementById("absenceForm");
    const resetBtn = document.getElementById("resetBtn");

    if (classSelect) {
      classSelect.addEventListener("change", (e) =>
        this.loadStudents(e.target.value)
      );
    }

    if (absenceForm) {
      absenceForm.addEventListener("submit", (e) => this.handleSubmit(e));
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => this.resetForm());
    }
  }

  showPage(pageName) {
    document.querySelectorAll(".page").forEach((page) => {
      page.classList.remove("active");
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.remove("active");
    });

    document.getElementById(`${pageName}-page`).classList.add("active");
    document.querySelector(`[data-page="${pageName}"]`).classList.add("active");

    if (pageName === "admin") {
      this.loadAdminDashboard();
    } else if (pageName === "counseling") {
      this.loadCounselingDashboard();
    }
  }

  // UPDATED: Save to Supabase when recording absence
  async recordAbsence(classId, students) {
    const today = new Date().toISOString().split("T")[0];
    const monthKey = new Date().toISOString().slice(0, 7);

    if (!this.absenceRecords[classId]) {
      this.absenceRecords[classId] = {};
    }

    if (!this.absenceRecords[classId][monthKey]) {
      this.absenceRecords[classId][monthKey] = {};
    }

    // Save each absence to Supabase
    for (const student of students) {
      if (!this.absenceRecords[classId][monthKey][student]) {
        this.absenceRecords[classId][monthKey][student] = [];
      }

      if (!this.absenceRecords[classId][monthKey][student].includes(today)) {
        this.absenceRecords[classId][monthKey][student].push(today);

        try {
          // Save to Supabase
          const { data, error } = await this.supabase
            .from('absence_records')
            .insert([
              {
                class_id: classId,
                student_name: student,
                absence_date: today,
                device_id: this.deviceId,
                month_key: monthKey
              }
            ]);

          if (error) throw error;

          console.log("✅ Absence saved to Supabase:", student);
        } catch (error) {
          console.error("❌ Error saving to Supabase:", error);
          // Keep in local storage for offline support
          this.saveToLocalStorage("absenceRecords", this.absenceRecords);
        }

        // Check if counseling is needed
        if (this.absenceRecords[classId][monthKey][student].length >= 5) {
          await this.addToCounselingList(
            classId,
            student,
            this.absenceRecords[classId][monthKey][student].length
          );
        }
      }
    }

    this.saveToLocalStorage("absenceRecords", this.absenceRecords);
    this.resetForm();
  }

  // UPDATED: Add to counseling list and save to Supabase
  async addToCounselingList(classId, studentName, absenceCount) {
    if (!this.counselingList[classId]) {
      this.counselingList[classId] = {};
    }

    const today = new Date().toISOString().split("T")[0];
    
    this.counselingList[classId][studentName] = {
      absenceCount: absenceCount,
      dateAdded: today,
      class: this.classNames[classId].replace("copy of ", "")
    };

    try {
      // Save to Supabase
      const { data, error } = await this.supabase
        .from('counseling_records')
        .upsert([
          {
            class_id: classId,
            student_name: studentName,
            absence_count: absenceCount,
            date_added: today,
            class_display_name: this.classNames[classId].replace("copy of ", "")
          }
        ]);

      if (error) throw error;
      console.log("✅ Counseling record saved to Supabase:", studentName);
    } catch (error) {
      console.error("❌ Error saving counseling record:", error);
    }

    this.saveToLocalStorage("counselingList", this.counselingList);
  }

  // NEW: Sync local data with Supabase
  async syncLocalDataWithSupabase() {
    try {
      // Sync absence records
      for (const classId in this.absenceRecords) {
        for (const monthKey in this.absenceRecords[classId]) {
          for (const student in this.absenceRecords[classId][monthKey]) {
            const dates = this.absenceRecords[classId][monthKey][student];
            
            for (const date of dates) {
              const { error } = await this.supabase
                .from('absence_records')
                .upsert({
                  class_id: classId,
                  student_name: student,
                  absence_date: date,
                  device_id: this.deviceId,
                  month_key: monthKey
                }, {
                  onConflict: 'class_id,student_name,absence_date'
                });
              
              if (error) console.error("Error syncing absence:", error);
            }
          }
        }
      }

      // Sync counseling records
      for (const classId in this.counselingList) {
        for (const student in this.counselingList[classId]) {
          const data = this.counselingList[classId][student];
          
          const { error } = await this.supabase
            .from('counseling_records')
            .upsert({
              class_id: classId,
              student_name: student,
              absence_count: data.absenceCount,
              date_added: data.dateAdded,
              class_display_name: data.class
            });
          
          if (error) console.error("Error syncing counseling:", error);
        }
      }

      console.log("✅ All local data synced with Supabase");
    } catch (error) {
      console.error("❌ Error syncing with Supabase:", error);
    }
  }

  // The rest of your existing methods remain the same (just the ones above are modified)
  async loadClasses() {
    console.log("🔄 Starting to load classes from Google Sheets...");
    console.log('📊 Using sheet names with "copy of" prefix');

    for (const classId in this.classNames) {
      await this.loadStudentsFromSheet(classId);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  async loadStudentsFromSheet(classId) {
    const className = this.classNames[classId];

    try {
      const range = `${className}!B:B`;
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${
        this.SPREADSHEET_ID
      }/values/${encodeURIComponent(range)}?key=${this.API_KEY}`;

      console.log(`📡 Fetching from: ${className}`);

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (data.values && data.values.length > 0) {
        const students = data.values
          .flat()
          .filter((name) => name && name.toString().trim() !== "")
          .filter((name) => !name.toString().includes("اسم الطالب"));

        this.studentsData[classId] = students;
        console.log(
          `✅ SUCCESS: Loaded ${students.length} students from "${className}"`
        );
      } else {
        console.warn(`⚠️ No data found in "${className}"`);
        this.studentsData[classId] = [];
      }
    } catch (error) {
      console.error(`❌ ERROR loading "${className}":`, error);
      this.studentsData[classId] = [];
    }
  }

  async loadStudents(classId) {
    const studentsList = document.getElementById("studentsList");
    const formTitle = document.getElementById("formTitle");

    if (!classId) {
      studentsList.innerHTML = "";
      return;
    }

    studentsList.innerHTML =
      '<div class="loading">🔄 جاري تحميل البيانات...</div>';

    const students = this.studentsData[classId] || [];

    // Display name without "copy of" for better UX
    const displayName = this.classNames[classId].replace("copy of ", "");

    if (students.length === 0) {
      studentsList.innerHTML = `
                <div style="background: #fff3cd; color: #856404; padding: 15px; border-radius: 5px; text-align: center;">
                    ⚠️ جاري تحميل البيانات من "${this.classNames[classId]}"<br>
                </div>
            `;
      return;
    }

    formTitle.textContent = `نموذج غياب - ${displayName}`;

    studentsList.innerHTML = students
      .map(
        (student) => `
            <div class="student-item">
                <input type="checkbox" id="${classId}_${student}" name="absentStudents" value="${student}">
                <label for="${classId}_${student}">${student}</label>
            </div>
        `
      )
      .join("");
  }

  async handleSubmit(e) {
    e.preventDefault();

    const classSelect = document.getElementById("classSelect");
    const classId = classSelect.value;

    if (!classId) {
      this.showMessage("يرجى اختيار الفصل أولاً", "error");
      return;
    }

    const selectedStudents = Array.from(
      document.querySelectorAll('input[name="absentStudents"]:checked')
    ).map((checkbox) => checkbox.value);

    if (selectedStudents.length === 0) {
      this.showMessage("يرجى اختيار طالب واحد على الأقل", "error");
      return;
    }

    await this.recordAbsence(classId, selectedStudents);
    this.showSuccessMessage();
  }

  showSuccessMessage() {
    const successCard = document.createElement("div");
    successCard.className = "success-message-card";
    successCard.innerHTML = `
            <div style="background: #d4edda; color: #155724; padding: 15px; border-radius: 8px; border: 1px solid #c3e6cb; margin: 15px 0; text-align: center; font-weight: bold;">
                ✅ تم تسجيل الغياب بنجاح
            </div>
        `;

    const form = document.getElementById("absenceForm");
    form.parentNode.insertBefore(successCard, form.nextSibling);

    setTimeout(() => {
      successCard.remove();
    }, 5000);
  }

  // Auto-clean system (modified to also clean Supabase)
  startAutoClean() {
    const checkAndClean = () => {
      const now = new Date();
      const today = now.toDateString();

      if (this.lastCleanDate !== today) {
        const hours = now.getHours();

        if (hours === 0) {
          console.log("🕛 منتصف الليل - تنظيف سجل الغياب...");
          this.cleanDailyAbsenceData();
        }
      }
    };

    setInterval(checkAndClean, 60000);
    checkAndClean();
  }

  async cleanDailyAbsenceData() {
    const today = new Date().toDateString();

    // Clear all absence records but keep counseling list
    this.absenceRecords = {};
    this.lastCleanDate = today;

    this.saveToLocalStorage("absenceRecords", this.absenceRecords);
    this.saveToLocalStorage("lastCleanDate", this.lastCleanDate);

    // Also clear from Supabase (optional - only if you want to clear daily)
    // await this.clearSupabaseAbsences();

    console.log("✅ تم تنظيف سجل الغياب اليومي تلقائياً");
    this.showAutoCleanNotification();

    if (document.getElementById("admin-page").classList.contains("active")) {
      this.loadAdminDashboard();
    }
  }

  cleanOldData() {
    const today = new Date().toDateString();
    if (this.lastCleanDate !== today) {
      console.log("🔄 تنظيف البيانات القديمة...");
      this.cleanDailyAbsenceData();
    }
  }

  showAutoCleanNotification() {
    const notification = document.createElement("div");
    notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #d4edda;
            color: #155724;
            padding: 15px;
            border-radius: 8px;
            border: 1px solid #c3e6cb;
            z-index: 1000;
            box-shadow: 0 4px 12px rgba(0,0,0,0.1);
            font-weight: bold;
        `;
    notification.innerHTML = "🔄 تم تنظيف سجل الغياب تلقائياً للبدء بيوم جديد";

    document.body.appendChild(notification);

    setTimeout(() => {
      notification.remove();
    }, 5000);
  }

  resetForm() {
    document.getElementById("absenceForm").reset();
    const message = document.getElementById("message");
    message.style.display = "none";
  }

  showMessage(text, type) {
    const message = document.getElementById("message");
    message.textContent = text;
    message.className = `message ${type}`;
    message.style.display = "block";

    setTimeout(() => {
      message.style.display = "none";
    }, 5000);
  }

  loadAdminDashboard() {
    this.updateAdminStats();
    this.displayAbsenceRecords();
  }

  loadCounselingDashboard() {
    this.displayCounselingList();
  }

  updateAdminStats() {
    let totalAbsences = 0;
    let studentsWithAbsences = 0;

    Object.values(this.absenceRecords).forEach((classData) => {
      Object.values(classData).forEach((monthData) => {
        Object.values(monthData).forEach((absences) => {
          totalAbsences += absences.length;
          studentsWithAbsences++;
        });
      });
    });

    let counselingCount = 0;
    Object.values(this.counselingList).forEach((classData) => {
      counselingCount += Object.keys(classData).length;
    });

    const today = new Date().toISOString().split("T")[0];
    let todayAbsentStudents = 0;

    Object.values(this.absenceRecords).forEach((classData) => {
      Object.values(classData).forEach((monthData) => {
        Object.values(monthData).forEach((absences) => {
          if (absences.includes(today)) {
            todayAbsentStudents++;
          }
        });
      });
    });

    const statsContainer = document.querySelector(".stats");
    if (statsContainer) {
      statsContainer.innerHTML = `
                <div class="stat-card">
                    <div class="stat-number">${counselingCount}</div>
                    <div class="stat-label">طالب يحتاج متابعة</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${totalAbsences}</div>
                    <div class="stat-label">غياب إجمالي</div>
                </div>
                <div class="stat-card">
                    <div class="stat-number">${todayAbsentStudents}</div>
                    <div class="stat-label">طالب متغيب اليوم</div>
                </div>
            `;
    }
  }

  displayAbsenceRecords() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;

    const hasData = Object.keys(this.absenceRecords).some((classId) => {
      const classData = this.absenceRecords[classId];
      return Object.keys(classData).some((monthKey) => {
        const monthData = classData[monthKey];
        return Object.keys(monthData).length > 0;
      });
    });

    if (!hasData) {
      dashboard.innerHTML = `
                <div style="text-align: center; padding: 40px; background: #f8f9fa; border-radius: 8px; color: #6c757d;">
                    📊 لا توجد غيابات مسجلة لهذا اليوم
                    <br>
                    <small>سيتم تنظيف السجل تلقائياً عند منتصف الليل</small>
                </div>
            `;
      return;
    }

    let html = "";

    Object.keys(this.absenceRecords).forEach((classId) => {
      const classData = this.absenceRecords[classId];
      const className = this.classNames[classId].replace("copy of ", "");

      let classHtml = `
                <div class="class-card">
                    <h3>${className}</h3>
                    <ul class="absent-list">
            `;

      let hasAbsences = false;

      Object.keys(classData).forEach((monthKey) => {
        const monthData = classData[monthKey];

        Object.keys(monthData).forEach((student) => {
          const absences = monthData[student];
          if (absences.length > 0) {
            hasAbsences = true;
            const lastAbsence = absences[absences.length - 1];
            classHtml += `
                            <li>
                                <div class="student-info">
                                    <span>${student}</span>
                                    <span class="absence-count">${
                                      absences.length
                                    } غياب</span>
                                </div>
                                <small>آخر غياب: ${this.formatDate(
                                  lastAbsence
                                )}</small>
                            </li>
                        `;
          }
        });
      });

      if (!hasAbsences) {
        classHtml += "<li>لا توجد غيابات مسجلة لهذا اليوم</li>";
      }

      classHtml += "</ul></div>";
      html += classHtml;
    });

    dashboard.innerHTML = html;
  }

  displayCounselingList() {
    const counselingContainer = document.getElementById("counselingList");
    if (!counselingContainer) return;

    let counselingCount = 0;
    let counselingHtml = "";

    Object.keys(this.counselingList).forEach((classId) => {
      const classData = this.counselingList[classId];

      Object.keys(classData).forEach((student) => {
        counselingCount++;
        const data = classData[student];
        counselingHtml += `
                    <li>
                        <div class="student-info">
                            <strong>${student}</strong>
                            <span class="absence-count">${
                              data.absenceCount
                            } غياب</span>
                        </div>
                        <div>${data.class}</div>
                        <small>تم الإضافة: ${this.formatDate(
                          data.dateAdded
                        )}</small>
                    </li>
                `;
      });
    });

    if (counselingCount === 0) {
      counselingContainer.innerHTML =
        '<div class="loading">لا توجد حالات تحتاج متابعة</div>';
      return;
    }

    counselingContainer.innerHTML = counselingHtml;
  }

  formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString("ar-SA");
  }

  getClassDisplayName(classId) {
    return this.classNames[classId].replace("copy of ", "");
  }

  saveToLocalStorage(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
      console.error("Error saving to localStorage:", error);
    }
  }

  loadFromLocalStorage(key) {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error("Error loading from localStorage:", error);
      return null;
    }
  }
}

// Initialize the system
document.addEventListener("DOMContentLoaded", () => {
  window.attendanceSystem = new AttendanceSystem();
});
