

const $ = (id) => document.getElementById(id);

// ฟังก์ชันเชื่อมต่อ API
async function api(url, options = {}) {
  const headers = { ...options.headers };

  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "เกิดข้อผิดพลาด");
  }

  return data;
}

// เพิ่มหนังสือ
$("bookForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  try {
    const formData = new FormData();

    formData.append("title", $("title").value);
    formData.append("author", $("author").value);
    formData.append("quantity", $("quantity").value);

    const coverFile = $("cover").files[0];

    if (coverFile) {
      formData.append("cover", coverFile);
    }

    await api("/api/books", {
      method: "POST",
      body: formData
    });

    alert("เพิ่มหนังสือสำเร็จ");
    e.target.reset();
    loadBooks();
  } catch (error) {
    alert(error.message);
  }
});

// เพิ่มสมาชิก
$("memberForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  try {
    await api("/api/members", {
      method: "POST",
      body: JSON.stringify({
        name: $("memberName").value,
        phone: $("phone").value
      })
    });

    alert("เพิ่มสมาชิกสำเร็จ");
    e.target.reset();
    loadMembers();
  } catch (error) {
    alert(error.message);
  }
});

// โหลดรายการหนังสือ
async function loadBooks() {
  try {
    const books = await api("/api/books");

    $("bookList").innerHTML = `
      <table>
        <tr>
          <th>รูปปก</th>
          <th>ชื่อหนังสือ</th>
          <th>ผู้แต่ง</th>
          <th>จำนวนทั้งหมด</th>
          <th>คงเหลือ</th>
          <th>จัดการ</th>
        </tr>
        ${books.map(b => `
          <tr>
            <td>
              ${
                b.cover
                  ? `<img
                      src="${escapeHTML(b.cover)}"
                      alt="ปกหนังสือ"
                      class="book-cover"
                    >`
                  : "ไม่มีรูป"
              }
            </td>
            <td>${escapeHTML(b.title)}</td>
            <td>${escapeHTML(b.author)}</td>
            <td>${b.quantity}</td>
            <td>${b.available}</td>
            <td>
              <button onclick="deleteBook(${b.id})">
                ลบ
              </button>
            </td>
          </tr>
        `).join("")}
      </table>
    `;

    $("borrowBook").innerHTML = books
      .filter(b => b.available > 0)
      .map(b => `
        <option value="${b.id}">
          ${escapeHTML(b.title)} (เหลือ ${b.available})
        </option>
      `).join("");

  } catch (error) {
    alert(error.message);
  }
}

// ป้องกันข้อความ HTML แทรกในหน้าเว็บ
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// ลบหนังสือ
async function deleteBook(id) {
  if (!confirm("ต้องการลบหนังสือหรือไม่?")) return;

  try {
    await api(`/api/books/${id}`, { method: "DELETE" });
    alert("ลบหนังสือสำเร็จ");
    loadBooks();
  } catch (error) {
    alert(error.message);
  }
}

// โหลดสมาชิก
async function loadMembers() {
  try {
    const members = await api("/api/members");

    $("borrowMember").innerHTML = members.map(m => `
      <option value="${m.id}">
        ${escapeHTML(m.name)}
      </option>
    `).join("");
  } catch (error) {
    alert(error.message);
  }
}

// ยืมหนังสือ
$("borrowForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  try {
    await api("/api/borrow", {
      method: "POST",
      body: JSON.stringify({
        book_id: Number($("borrowBook").value),
        member_id: Number($("borrowMember").value),
        due_date: $("dueDate").value
      })
    });

    alert("ยืมหนังสือสำเร็จ");
    e.target.reset();
    loadBooks();
    loadLoans();
  } catch (error) {
    alert(error.message);
  }
});

// โหลดประวัติการยืม-คืน
async function loadLoans() {
  try {
    const loans = await api("/api/loans");

    $("loanList").innerHTML = `
      <table>
        <tr>
          <th>หนังสือ</th>
          <th>ผู้ยืม</th>
          <th>วันที่ยืม</th>
          <th>กำหนดคืน</th>
          <th>สถานะ</th>
          <th>จัดการ</th>
        </tr>
        ${loans.map(l => `
          <tr>
            <td>${escapeHTML(l.book_title)}</td>
            <td>${escapeHTML(l.member_name)}</td>
            <td>${l.borrow_date}</td>
            <td>${l.due_date}</td>
            <td>${l.status === "borrowed" ? "กำลังยืม" : "คืนแล้ว"}</td>
            <td>
              ${l.status === "borrowed" ?
                `<button class="return-btn"
                  onclick="returnBook(${l.id})">คืนหนังสือ</button>`
                : l.return_date}
            </td>
          </tr>
        `).join("")}
      </table>
    `;
  } catch (error) {
    alert(error.message);
  }
}

// คืนหนังสือ
async function returnBook(id) {
  if (!confirm("ยืนยันการคืนหนังสือหรือไม่?")) return;

  try {
    await api(`/api/return/${id}`, { method: "POST" });

    alert("คืนหนังสือสำเร็จ");
    loadBooks();
    loadLoans();
  } catch (error) {
    alert(error.message);
  }
}

// โหลดข้อมูลเมื่อเปิดเว็บไซต์
loadBooks();
loadMembers();
loadLoans();
