// login.js - Xử lý logic đăng nhập Cổng Quản trị Pawpal-er

(function() {
    const formLogin = document.getElementById('formAdminLogin');
    const inputEmail = document.getElementById('inputAdminEmail');
    const inputPassword = document.getElementById('inputAdminPassword');
    const btnSubmit = document.getElementById('btnSubmitAdminLogin');
    const errorMsg = document.getElementById('loginErrorMessage');
    const btnToggleView = document.getElementById('btnTogglePasswordView');

    const sectionLogin = document.getElementById('sectionLogin');
    const sectionChangePass = document.getElementById('sectionFirstChangePassword');
    const formChangePass = document.getElementById('formFirstChangePassword');
    const inputNewPass = document.getElementById('inputNewPassword');
    const inputConfirmPass = document.getElementById('inputConfirmPassword');
    const btnSubmitChangePass = document.getElementById('btnSubmitChangePass');
    const changePassErrorMsg = document.getElementById('changePassErrorMessage');
    const progressStatus = document.getElementById('adminLoginStatus');

    let currentAuthenticatedUser = null;

    function beginProgress(button, initialLabel) {
        const idleLabel = button.textContent;
        let timer;
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        function phase(label) {
            button.textContent = label;
            progressStatus.textContent = label;
            progressStatus.classList.add('login-status-sr');
            clearTimeout(timer);
            timer = setTimeout(() => {
                progressStatus.textContent = 'Kết nối đang chậm, vui lòng chờ.';
                progressStatus.classList.remove('login-status-sr');
            }, 5000);
        }
        function reset() {
            button.disabled = false;
            button.textContent = idleLabel;
            button.removeAttribute('aria-busy');
            progressStatus.textContent = '';
            progressStatus.classList.add('login-status-sr');
        }
        phase(initialLabel);
        return { phase, finish(navigating) {
            clearTimeout(timer);
            if (!navigating) reset();
            else window.addEventListener('pageshow', function onRestore(event) {
                if (!event.persisted) return;
                window.removeEventListener('pageshow', onRestore);
                reset();
            });
        } };
    }

    // Ẩn/Hiện mật khẩu
    if (btnToggleView && inputPassword) {
        btnToggleView.addEventListener('click', () => {
            const isPass = inputPassword.type === 'password';
            inputPassword.type = isPass ? 'text' : 'password';
            btnToggleView.textContent = isPass ? 'Ẩn' : 'Hiện';
            btnToggleView.setAttribute('aria-pressed', String(isPass));
            btnToggleView.setAttribute('aria-label', isPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
        });
    }

    function showError(msg) {
        if (errorMsg) {
            errorMsg.textContent = msg;
            errorMsg.style.display = 'block';
        }
    }

    function clearError() {
        if (errorMsg) {
            errorMsg.textContent = '';
            errorMsg.style.display = 'none';
        }
    }

    function showChangePassError(msg) {
        if (changePassErrorMsg) {
            changePassErrorMsg.textContent = msg;
            changePassErrorMsg.style.display = 'block';
        }
    }

    // Xử lý nạp Supabase Client
    function getDb() {
        return window.getSupabaseClient ? window.getSupabaseClient() : window.SupabaseClient;
    }

    async function loadStaffContext(db) {
        const { data, error } = await db.rpc('get_staff_login_context');
        if (error) throw new Error('Không thể kiểm tra quyền đăng nhập. Vui lòng thử lại.');
        return data;
    }

    async function clearAdminLogin(db) {
        currentAuthenticatedUser = null;
        localStorage.removeItem('pawpal_admin_user');
        sessionStorage.removeItem('pawpal_admin_user');
        await db.auth.signOut({ scope: 'local' });
    }

    // Xử lý Đăng nhập Cổng Quản trị
    if (formLogin) {
        btnSubmit.disabled = false;
        btnSubmit.textContent = 'Đăng nhập hệ thống';
        formLogin.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (btnSubmit.disabled) return;
            clearError();

            const email = inputEmail.value.trim();
            const password = inputPassword.value;

            if (!email || !password) {
                showError('Vui lòng nhập đầy đủ Email công vụ và Mật khẩu.');
                return;
            }

            const db = getDb();
            if (!db) {
                showError('Không thể kết nối đến máy chủ xác thực. Vui lòng thử lại sau.');
                return;
            }

            const progress = beginProgress(btnSubmit, 'Đang xác thực…');
            let navigating = false;

            try {
                // 1. Xác thực thông tin đăng nhập qua Supabase Auth
                const { data: authData, error: authErr } = await db.auth.signInWithPassword({
                    email: email,
                    password: password
                });

                if (authErr || !authData?.user) {
                    const connectionError = authErr?.name === 'AuthRetryableFetchError' || authErr?.status >= 500;
                    showError(connectionError ? 'Không thể kết nối để xác thực. Vui lòng thử lại.' : 'Email hoặc mật khẩu không chính xác.');
                    return;
                }

                const authUser = authData.user;
                currentAuthenticatedUser = authUser;

                // V1: trạng thái công việc và quyền lấy từ quan hệ vai trò trên máy chủ.
                progress.phase('Đang kiểm tra quyền truy cập…');
                const context = await loadStaffContext(db);
                const staffRecord = context?.staff;

                if (!context?.is_staff || !staffRecord) {
                    // TÀI KHOẢN KHÁCH HÀNG HOẶC KHÔNG THUỘC STAFF -> TỪ CHỐI VÀ ĐĂNG XUẤT NGAY LẬP TỨC
                    await clearAdminLogin(db);
                    showError('Tài khoản này không có quyền truy cập Cổng Quản trị Pawpal-er. Vui lòng đăng nhập tại Cổng Khách hàng.');
                    return;
                }

                // 3. Kiểm tra trạng thái hoạt động của nhân viên
                if (!context.is_active) {
                    await clearAdminLogin(db);
                    showError('Tài khoản công vụ của bạn đã bị khóa hoặc tạm ngưng hoạt động. Vui lòng liên hệ Quản lý.');
                    return;
                }

                const staff = staffRecord;

                // 5. Kiểm tra yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên
                if (staff.must_change_password) {
                    sectionLogin.classList.remove('active');
                    sectionChangePass.classList.add('active');
                    inputNewPass.focus();
                    return;
                }

                // Auth quản lý thời điểm đăng nhập; không ghi last_login_at vào staff V1.
                if (!staff.permission_codes?.length) {
                    await clearAdminLogin(db);
                    showError('Tài khoản chưa được cấp quyền quản trị. Vui lòng liên hệ Quản lý.');
                    return;
                }
                navigating = await finalizeAdminLogin(staff, authUser, progress);

            } catch (err) {
                console.error('[AdminLogin] Exception:', err);
                await clearAdminLogin(db).catch(() => {});
                showError(err.message || 'Đã xảy ra sự cố trong quá trình xác thực. Vui lòng thử lại.');
            } finally {
                progress.finish(navigating);
            }
        });
    }

    // Xử lý Lưu mật khẩu mới lần đầu
    if (formChangePass) {
        formChangePass.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (btnSubmitChangePass.disabled) return;
            if (changePassErrorMsg) changePassErrorMsg.style.display = 'none';

            const newPass = inputNewPass.value;
            const confirmPass = inputConfirmPass.value;

            if (!newPass || newPass.length < 6) {
                showChangePassError('Mật khẩu mới phải có tối thiểu 6 ký tự.');
                return;
            }
            if (newPass !== confirmPass) {
                showChangePassError('Xác nhận mật khẩu không khớp. Vui lòng nhập lại.');
                return;
            }

            const progress = beginProgress(btnSubmitChangePass, 'Đang cập nhật mật khẩu…');
            let navigating = false;

            const db = getDb();
            try {
                const { data: sessionData, error: sessionError } = await db.auth.getSession();
                if (sessionError || !sessionData?.session?.access_token) throw new Error('Phiên đăng nhập đã hết hạn.');
                const response = await fetch('/api/admin/auth/complete-password-change', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sessionData.session.access_token },
                    body: JSON.stringify({ password: newPass })
                });
                if (!response.ok) throw new Error('Không thể hoàn tất đổi mật khẩu công vụ. Vui lòng thử lại.');
                const { data: renewed, error: renewError } = await db.auth.signInWithPassword({ email: currentAuthenticatedUser.email, password: newPass });
                if (renewError || !renewed?.user) throw new Error('Mật khẩu đã đổi. Vui lòng đăng nhập lại.');
                progress.phase('Đang kiểm tra quyền truy cập…');
                const context = await loadStaffContext(db);
                if (!context?.is_active || context.staff?.must_change_password || !context.staff?.permission_codes?.length) {
                    await clearAdminLogin(db);
                    throw new Error('Tài khoản chưa có quyền quản trị. Vui lòng liên hệ Quản lý.');
                }
                navigating = await finalizeAdminLogin(context.staff, renewed.user, progress);

            } catch (err) {
                console.error('[ChangePassword] Exception:', err);
                showChangePassError('Không thể cập nhật mật khẩu: ' + err.message);
            } finally {
                progress.finish(navigating);
            }
        });
    }

    // Hoàn tất phiên đăng nhập và chuyển hướng
    async function finalizeAdminLogin(staff, authUser, progress) {
        const roles = Array.isArray(staff.access_roles) ? staff.access_roles : [];
        if (roles.length !== 1 || !['ADMIN', 'STAFF'].includes(roles[0])) {
            await clearAdminLogin(getSupabaseClient());
            showError('Tài khoản chưa có vai trò hợp lệ. Vui lòng liên hệ Quản lý.');
            return;
        }
        const primaryRole = roles[0];

        const adminSession = {
            id: staff.id,
            rawId: staff.id,
            auth_user_id: authUser.id,
            name: staff.full_name || 'Nhân viên PawPal',
            full_name: staff.full_name || 'Nhân viên PawPal',
            phone: staff.phone_number || staff.phone || '',
            email: authUser.email || staff.email || '',
            role: primaryRole.toLowerCase(),
            system_role: primaryRole,
            access_roles: roles,
            position: staff.job_title || staff.specialization || 'Nhân viên',
            permissions: Array.isArray(staff.permission_codes) ? staff.permission_codes : [],
            _source: 'supabase_auth'
        };

        localStorage.setItem('pawpal_admin_user', JSON.stringify(adminSession));
        sessionStorage.setItem('pawpal_admin_user', JSON.stringify(adminSession));

        // Cô lập nghiêm ngặt: Tuyệt đối không để tài khoản công vụ ghi đè lên session Khách hàng
        try {
            const cusUser = JSON.parse(localStorage.getItem('pawpal_current_user') || 'null');
            if (cusUser && (cusUser.system_role === 'ADMIN' || cusUser.system_role === 'STAFF' || cusUser.role === 'admin')) {
                localStorage.removeItem('pawpal_current_user');
                sessionStorage.removeItem('pawpal_current_user');
            }
        } catch (e) {}

        progress.phase('Đang mở trang quản trị…');
        window.location.replace(primaryRole === 'ADMIN' ? '/admin#tab-dashboard-business' : '/admin#tab-dashboard');
        return true;
    }
})();
