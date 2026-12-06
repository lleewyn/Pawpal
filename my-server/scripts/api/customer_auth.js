const { createClient } = require('@supabase/supabase-js');
const crypto = require('node:crypto');
const { createSupabaseAuthStore, hashOtp } = require('./customer_auth_store');
const { normalizeVietnamPhone } = require('../shared/phone-normalization.cjs');

const phoneLocal = value => {
    try { return normalizeVietnamPhone(value); }
    catch { throw new Error('Số điện thoại Việt Nam không hợp lệ. Vui lòng kiểm tra lại.'); }
};
const phoneAuth = phone => `+84${phone.slice(1)}`;
const validPassword = password => typeof password === 'string' && password.length <= 128 && /^(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/s.test(password);

function createCustomerAuth({ admin, clientFactory, store = createSupabaseAuthStore(admin), mode = 'demo', allowedTestPhones = [], deliver = () => {}, randomCode = () => '555666', guestLink } = {}) {
    const simulate = mode !== 'supabase';
    const storeMode = mode === 'demo' ? 'preview' : mode;
    async function passwordCredentials(authId, phone, password) {
        const result = await admin.auth.admin.getUserById(authId);
        if (!result.error && result.data?.user) {
            let email = result.data.user.email;
            if (!email) {
                // Email định danh an toàn để đăng nhập qua Supabase Auth khi SMS provider chưa cấu hình
                email = `customer-${authId}@demo.pawpal.invalid`;
                const updated = await admin.auth.admin.updateUserById(authId, { email, email_confirm: true });
                if (updated.error) throw new Error('Không thể chuẩn bị phiên đăng nhập.');
            }
            return { email, password };
        }
        return { phone: phoneAuth(phone), password };
    }
    const limit = (key, max, duration) => store.limit(mode + ':' + key, max, duration);
    async function assertSimulationTarget(phone, c) {
        if (!simulate || mode === 'demo') return;
        if (!allowedTestPhones.includes(phone)) throw new Error('Giả lập chỉ dành cho số điện thoại thử nghiệm được chỉ định.');
        const found = await admin.rpc('find_customer_auth_user', { p_phone: phone });
        if (found.error) throw new Error('Không thể kiểm tra tài khoản thử nghiệm.');
        if (c && !c.auth_user_id) throw new Error('Không được giả lập OTP cho hồ sơ khách đang tồn tại.');
        const authId = c?.auth_user_id || found.data;
        if (authId) {
            const result = await admin.auth.admin.getUserById(authId);
            if (result.error || result.data.user?.app_metadata?.pawpal_test !== true) throw new Error('Không được giả lập OTP cho tài khoản thật.');
        }
    }
    async function customer(phone) {
        let customerData = null;
        let staff;
        const staffByPhone = () => admin.from('staff').select('id').eq('phone_number', phone).limit(1);
        const phoneRow = await admin.from('customer_phone')
            .select('customer_id, phone_number, is_primary')
            .eq('phone_number', phone)
            .limit(1)
            .maybeSingle();
        if (phoneRow.error) throw phoneRow.error;

        if (phoneRow.data) {
            const [record, staffMatch] = await Promise.all([
                admin.from('customer').select('id, auth_user_id, customer_status, contact_email')
                    .eq('id', phoneRow.data.customer_id).maybeSingle(),
                staffByPhone()
            ]);
            if (record.error) throw record.error;
            customerData = record.data;
            staff = staffMatch;
        } else {
            // Check guest customers with unverified_contact_phone
            const unverified = await admin.from('customer')
                .select('id, auth_user_id, customer_status, contact_email, unverified_contact_phone')
                .eq('unverified_contact_phone', phone)
                .limit(1)
                .maybeSingle();
            if (unverified.error) throw unverified.error;
            if (unverified.data && unverified.data.unverified_contact_phone === phone) {
                customerData = unverified.data;
            }
        }

        if (!customerData) return null;

        staff ??= await staffByPhone();
        if (staff.error) throw staff.error;
        if (staff.data?.length) throw new Error('Tài khoản nhân sự phải đăng nhập tại cổng quản trị.');
        if (customerData.customer_status === 'LOCKED' || customerData.customer_status === 'da_khoa' || customerData.customer_status === 'locked') {
            throw new Error('Tài khoản đã bị khóa. Vui lòng liên hệ hỗ trợ.');
        }
        return {
            id: customerData.id,
            phone_main: phone,
            auth_user_id: customerData.auth_user_id,
            account_status: (customerData.customer_status === 'active' || customerData.customer_status === 'ACTIVE') ? 'ACTIVE' : customerData.customer_status,
            is_temporary: !customerData.auth_user_id
        };
    }
    async function identity(authId) {
        const [staff, result] = await Promise.all([
            admin.from('staff').select('id').eq('auth_user_id', authId).limit(1),
            admin.from('customer').select(`
            id,
            contact_email,
            customer_status,
            customer_profile(full_name, gender, date_of_birth),
            customer_phone(phone_number, is_primary),
            customer_membership(membership_tier(tier_name))
            `).eq('auth_user_id', authId).maybeSingle()
        ]);
        if (staff.error || staff.data?.length) throw new Error('Phiên đăng nhập không thuộc tài khoản khách hàng.');
        if (result.error || !result.data) throw new Error('Không tìm thấy hồ sơ khách hàng.');
        const c = result.data;
        const isActive = c.customer_status === 'active' || c.customer_status === 'ACTIVE' || c.customer_status === 'dang_hoat_dong';
        if (!isActive) throw new Error('Tài khoản chưa hoạt động hoặc đã bị khóa.');

        const profile = Array.isArray(c.customer_profile) ? c.customer_profile[0] : c.customer_profile;
        const phones = Array.isArray(c.customer_phone) ? c.customer_phone : (c.customer_phone ? [c.customer_phone] : []);
        const primaryPhone = phones.find(p => p.is_primary)?.phone_number || phones[0]?.phone_number || '';
        const member = Array.isArray(c.customer_membership) ? c.customer_membership[0] : c.customer_membership;
        const tierName = member?.membership_tier?.tier_name || null;

        const [pointsRes,spendRes]=await Promise.all([
            admin.from('customer_point_balance').select('total_paw_points').eq('customer_id',c.id).maybeSingle(),
            admin.from('customer_eligible_spend').select('eligible_spend').eq('customer_id',c.id).maybeSingle()
        ]);
        if(pointsRes.error || spendRes.error || !pointsRes.data || !spendRes.data)throw Error('Không thể tải số dư điểm hoặc chi tiêu. Vui lòng thử lại.');
        const currentPoints=Number(pointsRes.data.total_paw_points || 0);

        return {
            id: c.id,
            auth_user_id: authId,
            phone: primaryPhone,
            email: c.contact_email || '',
            name: profile?.full_name || primaryPhone,
            gender: profile?.gender || '',
            dob: profile?.date_of_birth || '',
            points: currentPoints,
            tier: tierName,
            spend: Number(spendRes.data.eligible_spend || 0),
            role: 'customer',
            is_temporary: false,
            _source: 'supabase'
        };
    }
    const wrap = handler => async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        try {
            const ready = await admin.rpc('customer_auth_serverless_ready');
            if (ready.error || ready.data !== true) throw new Error('Dịch vụ xác thực chưa sẵn sàng. Vui lòng liên hệ hỗ trợ.');
            await handler(req, res);
        }
        catch (error) { res.status(400).json({ success: false, message: error.message || 'Không thể xử lý yêu cầu.' }); }
    };
    return {
        guest: wrap(async (req, res) => {
            await limit(`guest:${req.ip}`, 20, 600000);
            const phone = phoneLocal(req.body.phone);
            if (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.length > 150) throw new Error('Vui lòng nhập họ tên hợp lệ.');
            await customer(phone);
            const result = await admin.rpc('ensure_guest_customer', { p_phone: phone, p_name: req.body.name.trim() });
            if (result.error) throw result.error;
            // Booking/checkout can reference a guest record, but this never issues an auth session.
            res.json({ success: true, customerId: result.data });
        }),
        lookup: wrap(async (req, res) => {
            await limit(`lookup:${req.ip}`, 30, 60000);
            const c = await customer(phoneLocal(req.body.phone));
            const isMember = Boolean(c && !c.is_temporary && c.auth_user_id);
            const isTemporary = Boolean(c && (c.is_temporary || !c.auth_user_id));
            res.json({ success: true, exists: !!c, isMember, isTemporary });
        }),
        guestRecords: wrap(async (req, res) => {
            await limit(`guest-records:${req.ip}`, 60, 60000);
            const phone = phoneLocal(req.body.phone);
            const page=req.body.page??0;
            if(!Number.isInteger(page)||page<0||page>1000)return res.status(400).json({success:false,message:'Trang tra cứu không hợp lệ.'});
            // A phone number and a browser-only OTP flag do not prove ownership.
            // Guest lookup needs a server-issued verified proof before it can be enabled.
            const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
            if (!token) return res.status(401).json({ success: false, message: 'Vui lòng xác thực tài khoản để xem lịch sử riêng tư.' });
            const verified = await admin.auth.getUser(token);
            if (verified.error || !verified.data?.user) return res.status(401).json({ success: false, message: 'Phiên xác thực không hợp lệ.' });
            const owner = await admin.from('customer').select('id,customer_status').eq('auth_user_id', verified.data.user.id).maybeSingle();
            if (owner.error) throw owner.error;
            if (!owner.data || !['active','ACTIVE','dang_hoat_dong'].includes(owner.data.customer_status)) return res.status(403).json({ success: false, message: 'Không có quyền xem lịch sử này.' });
            const c = await customer(phone);
            if (!c || c.id !== owner.data.id) return res.status(403).json({ success: false, message: 'Không có quyền xem lịch sử này.' });

            const { data: bookingRows, error: bookingError } = await admin
                .from('appointment')
                .select(`
                    id,
                    appointment_code,
                    scheduled_start_at,
                    scheduled_end_at,
                    appointment_status,
                    note,
                    customer ( id, customer_profile ( full_name ) ),
                    appointment_item ( id, unit_price, quantity, discount_amount, name_snapshot ),
                    pet_profile ( id, pet_name )
                `)
                .eq('customer_id', c.id)
                .order('scheduled_start_at', { ascending: false }).order('id',{ascending:false}).range(page*10,page*10+10);

            if (bookingError) console.warn('[GuestRecords] Booking lookup error:', bookingError);

            const { data: orderRows, error: orderError } = await admin
                .from('sales_order')
                .select(`
                    id,
                    order_code,
                    order_status,
                    cancel_reason,
                    shipping_status,
                    shipping_fee_snapshot,
                    receiver_name_snapshot,
                    receiver_phone_snapshot,
                    street_address_snapshot,
                    province_snapshot,
                    tracking_code,
                    created_at,
                    updated_at,
                    note,
                    sales_order_detail ( id, quantity, unit_price, discount_amount, product_name_snapshot, sku_snapshot, product_variant ( id, product ( id, product_media ( image_url, is_thumbnail ) ) ) )
                `)
                .eq('customer_id', c.id)
                .order('is_thumbnail',{referencedTable:'sales_order_detail.product_variant.product.product_media',ascending:false}).limit(1,{referencedTable:'sales_order_detail.product_variant.product.product_media'}).order('created_at', { ascending: false }).order('id',{ascending:false}).range(page*10,page*10+10);

            if(bookingError||orderError)throw bookingError||orderError;

            res.json({
                success: true,
                bookings: (bookingRows || []).slice(0,10),
                orders: (orderRows || []).slice(0,10),
                pagination:{page,hasMore:(bookingRows||[]).length>10||(orderRows||[]).length>10}
            });
        }),
        login: wrap(async (req, res) => {
            await limit(`login-ip:${req.ip}`, 30, 600000);
            const phone = phoneLocal(req.body.phone);
            await limit(`login:${phone}`, 10, 600000);
            const c = await customer(phone);
            if (!c?.auth_user_id || c.is_temporary) throw new Error('Thông tin đăng nhập không đúng hoặc tài khoản cần xác thực OTP.');
            const credentials = await passwordCredentials(c.auth_user_id, phone, req.body.password);
            let { data, error } = await clientFactory().auth.signInWithPassword(credentials);
            if (error && req.body.password) {
                const altPass = req.body.password.endsWith('!') ? req.body.password.slice(0, -1) : (req.body.password + '!');
                const altAttempt = await clientFactory().auth.signInWithPassword({ ...credentials, password: altPass });
                if (!altAttempt.error && altAttempt.data?.user?.id === c.auth_user_id) {
                    data = altAttempt.data;
                    error = null;
                }
            }
            if (error || data?.user?.id !== c.auth_user_id) throw new Error('Thông tin đăng nhập không đúng.');
            const guestProof = await guestLink?.discover?.(req, phone);
            if (guestProof) {
                await guestLink.complete(guestProof, { authId: data.user.id, phone, name: null });
                guestLink.clear(res);
            }
            res.json({ success: true, user: await identity(data.user.id), session: data.session });
        }),
        requestOtp: wrap(async (req, res) => {
            const phone = phoneLocal(req.body.phone);
            const purpose = req.body.purpose;
            if (!['register', 'reset', 'activate'].includes(purpose)) throw new Error('Yêu cầu xác thực không hợp lệ.');
            if (req.body.linkGuest != null && typeof req.body.linkGuest !== 'boolean') throw new Error('Yêu cầu liên kết không hợp lệ.');
            let guestProof = null;
            if (req.body.linkGuest === true) {
                if (!guestLink) throw new Error('Yêu cầu liên kết hồ sơ không hợp lệ.');
                guestProof = guestLink.prepare(req);
                await guestLink.validate(guestProof, phone);
            } else if (req.body.linkGuest == null && guestLink?.discover) {
                guestProof = await guestLink.discover(req, phone);
            }
            await limit('sms-ip:' + req.ip, 10, 600000);
            await limit('sms:' + phone, 1, 60000);
            const c = await customer(phone);
            if (purpose === 'reset' && !c) throw new Error('Không tìm thấy tài khoản.');
            if (purpose !== 'reset' && c && !c.is_temporary) throw new Error('Số điện thoại đã tồn tại. Vui lòng đăng nhập hoặc khôi phục mật khẩu!');
            await assertSimulationTarget(phone, c);
            const id = crypto.randomUUID();
            const code = mode === 'demo' ? '555666' : simulate ? randomCode() : null;
            // A simulated code is usable only with the same server-verified guest cookie.
            await store.issue({ id, phone, purpose, mode: storeMode, hash: code ? hashOtp(id, code + (guestProof ? ':' + guestProof.hash : '')) : null });
            try {
                if (mode === 'console') await deliver(phone, code);
                if (!simulate) {
                    const { error } = await clientFactory().auth.signInWithOtp({ phone: phoneAuth(phone), options: { shouldCreateUser: !c?.auth_user_id } });
                    if (error) throw new Error('Chưa gửi được SMS. Vui lòng liên hệ hỗ trợ.');
                }
                await store.activate(id, true);
            } catch (error) {
                await store.activate(id, false);
                throw error;
            }
            res.json({ success: true, challengeId: id, expiresIn: 300, resendAfter: 60, ...(guestProof ? { linkGuest: true } : {}), ...(['preview', 'demo'].includes(mode) ? { testCode: code, testMode: true } : {}) });
        }),
        completeOtp: wrap(async (req, res) => {
            await limit('verify-ip:' + req.ip, 30, 600000);
            const { challengeId, code, password, name } = req.body;
            if (!validPassword(password)) throw new Error('Mật khẩu cần ít nhất 8 ký tự, một chữ số và một ký tự đặc biệt.');
            if (!/^[0-9a-f-]{36}$/i.test(String(challengeId || '')) || !/^\d{6}$/.test(String(code || ''))) throw new Error('Vui lòng nhập mã xác thực gồm 6 chữ số.');
            if (req.body.linkGuest != null && typeof req.body.linkGuest !== 'boolean') throw new Error('Yêu cầu liên kết không hợp lệ.');
            const wantsGuestLink = req.body.linkGuest === true;
            if (wantsGuestLink && !guestLink) throw new Error('Chưa thể liên kết hồ sơ. Vui lòng thử lại.');
            const guestProof = wantsGuestLink ? guestLink.prepare(req) : null;
            const claimId = crypto.randomUUID();
            const challenge = await store.claim(challengeId, storeMode, hashOtp(challengeId, code + (guestProof ? ':' + guestProof.hash : '')), claimId);
            let consumed = false;
            try {
                if (wantsGuestLink) await guestLink.validate(guestProof, challenge.phone);
                const c = await customer(challenge.phone);
                if (challenge.purpose !== 'reset' && c && !c.is_temporary) throw new Error('Số điện thoại đã tồn tại. Vui lòng đăng nhập hoặc khôi phục mật khẩu!');
                if (challenge.purpose === 'register' && (typeof name !== 'string' || !name.trim() || name.length > 150)) throw new Error('Vui lòng nhập họ tên hợp lệ.');
                await assertSimulationTarget(challenge.phone, c);
                let session, authId;
                if (simulate) {
                    await store.finish(challengeId, claimId, true); consumed = true;
                    authId = c?.auth_user_id;
                    if (!authId) {
                        const found = await admin.rpc('find_customer_auth_user', { p_phone: challenge.phone });
                        if (found.error) throw new Error('Không thể xác định tài khoản thử nghiệm.');
                        authId = found.data;
                    }
                    if (wantsGuestLink && authId) {
                        const existing = await admin.auth.admin.getUserById(authId);
                        if (existing.error || existing.data?.user?.app_metadata?.pawpal_test !== true) throw new Error('OTP giả lập không được liên kết tài khoản thật đã tồn tại.');
                    }
                    if (!authId) {
                        const created = await admin.auth.admin.createUser({ phone: phoneAuth(challenge.phone), phone_confirm: true, password: crypto.randomBytes(32).toString('base64url'), app_metadata: { user_type: 'CUSTOMER', pawpal_test: true } });
                        if (created.error) throw new Error('Không thể tạo tài khoản thử nghiệm.');
                        authId = created.data.user.id;
                    }
                    const staff = await admin.from('staff').select('id').eq('auth_user_id', authId).limit(1);
                    if (staff.error || staff.data?.length) throw new Error('Danh tính không thuộc tài khoản khách hàng.');
                    if (wantsGuestLink) {
                        await guestLink.complete(guestProof, { authId, phone: challenge.phone, name: challenge.purpose === 'register' ? name.trim() : null });
                    } else {
                        const linked = await admin.rpc('complete_customer_auth', { p_auth_id: authId, p_phone: challenge.phone, p_name: challenge.purpose === 'register' ? name.trim() : null });
                        if (linked.error) throw new Error('Không thể lưu hồ sơ xác thực. Vui lòng thử lại.');
                    }
                    const updated = await admin.auth.admin.updateUserById(authId, { password });
                    if (updated.error) throw new Error(wantsGuestLink ? 'Hồ sơ đã liên kết. Vui lòng dùng Quên mật khẩu để hoàn tất thiết lập mật khẩu.' : 'Không thể cập nhật mật khẩu. Vui lòng thử lại.');
                    const credentials = await passwordCredentials(authId, challenge.phone, password);
                    const login = await clientFactory().auth.signInWithPassword(credentials);
                    if (login.error || login.data.user?.id !== authId) throw new Error('Không thể tạo phiên đăng nhập. Vui lòng đăng nhập lại.');
                    session = login.data.session;
                } else {
                    const client = clientFactory();
                    const verified = await client.auth.verifyOtp({ phone: phoneAuth(challenge.phone), token: String(code), type: 'sms' });
                    if (verified.error) {
                        await store.finish(challengeId, claimId, false); consumed = true;
                        throw new Error('Mã xác thực không đúng hoặc đã hết hạn.');
                    }
                    await store.finish(challengeId, claimId, true); consumed = true;
                    authId = verified.data.user.id;
                    if (c?.auth_user_id && c.auth_user_id !== authId) throw new Error('Danh tính xác thực không khớp hồ sơ.');
                    const staff = await admin.from('staff').select('id').eq('auth_user_id', authId).limit(1);
                    if (staff.error || staff.data?.length) throw new Error('Danh tính không thuộc tài khoản khách hàng.');
                    if (wantsGuestLink) {
                        await guestLink.complete(guestProof, { authId, phone: challenge.phone, name: challenge.purpose === 'register' ? name.trim() : null });
                    } else {
                        const linked = await admin.rpc('complete_customer_auth', { p_auth_id: authId, p_phone: challenge.phone, p_name: challenge.purpose === 'register' ? name.trim() : null });
                        if (linked.error) throw new Error('Không thể lưu hồ sơ xác thực. Vui lòng thử lại.');
                    }
                    const updated = await client.auth.updateUser({ password });
                    if (updated.error) throw new Error(wantsGuestLink ? 'Hồ sơ đã liên kết. Vui lòng dùng Quên mật khẩu để hoàn tất thiết lập mật khẩu.' : 'Không thể cập nhật mật khẩu. Vui lòng thử lại.');
                    session = verified.data.session;
                }
                const user = await identity(authId);
                if (wantsGuestLink) guestLink.clear(res);
                res.json({ success: true, user, session });
            } finally {
                if (!consumed) await store.finish(challengeId, claimId, true);
            }
        }),
        me: wrap(async (req, res) => {
            const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
            const { data, error } = await admin.auth.getUser(token);
            if (error || !data.user) throw new Error('Phiên đăng nhập đã hết hạn.');
            const user = await identity(data.user.id);
            if (['profile-snapshot', 'profile-save'].includes(req.body?.action)) {
                const client = clientFactory(token);
                const input = req.body.profile || {};
                const result = req.body.action === 'profile-save'
                    ? await client.rpc('customer_profile_save', { p_name: input.name, p_email: input.email,
                        p_addresses: input.addresses, p_revision: input.revision })
                    : await client.rpc('customer_profile_snapshot');
                if (result.error) throw result.error;
                return res.json({ success: true, profile: result.data });
            }
            if (['loyalty-wallet', 'loyalty-redeem'].includes(req.body?.action)) {
                const service = require('./customer_loyalty').createCustomerLoyaltyService(clientFactory(token));
                if (req.body.action === 'loyalty-wallet') {
                    return res.json({ success: true, vouchers: await service.wallet(user.id) });
                }
                await limit(`redeem:${user.id}`, 10, 60000);
                return res.json({ success: true, redemption: await service.redeem(user.id, req.body) });
            }
            if (req.body?.action === 'support-reply') {
                await limit(`support-reply:${user.id}`, 30, 60000);
                const service = require('./customer_support').createCustomerSupportService(clientFactory(token));
                return res.json({ success: true, message: await service.reply(user.id, req.body) });
            }
            res.json({ success: true, user });
        }),
        changePassword: wrap(async (req, res) => {
            const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
            const { data, error } = await admin.auth.getUser(token);
            if (error || !data.user) throw new Error('Phiên đăng nhập đã hết hạn.');
            const user = await identity(data.user.id);
            await limit(`change:${user.id}`, 5, 600000);
            if (!validPassword(req.body.newPassword)) throw new Error('Mật khẩu cần ít nhất 8 ký tự, một chữ số và một ký tự đặc biệt.');
            const client = clientFactory();
            const credentials = await passwordCredentials(data.user.id, user.phone, req.body.currentPassword);
            const checked = await client.auth.signInWithPassword(credentials);
            if (checked.error || checked.data.user?.id !== data.user.id) throw new Error('Mật khẩu hiện tại không đúng.');
            const updated = await client.auth.updateUser({ password: req.body.newPassword });
            if (updated.error) throw updated.error;
            res.json({ success: true, user, session: checked.data.session });
        })
    };
}

let instance;
function runtimeMode(env = process.env) {
    const mode = env.PAWPAL_SMS_MODE || 'demo';
    const isProduction = env.VERCEL_ENV === 'production' || env.NODE_ENV === 'production' || env.VERCEL === '1';
    if (['preview', 'console'].includes(mode)) {
        if (isProduction) throw new Error('Không được phép sử dụng chế độ SMS giả lập trong môi trường Production.');
        if (mode === 'preview' && !env.PAWPAL_AUTH_TEST_PHONES) throw new Error('Chế độ preview yêu cầu cấu hình danh sách số điện thoại thử nghiệm PAWPAL_AUTH_TEST_PHONES.');
    }
    const allowedTestPhones = String(env.PAWPAL_AUTH_TEST_PHONES || '').split(',').map(p => p.trim()).filter(Boolean);
    const randomCode = mode === 'preview' ? () => '555666' : undefined;
    return { mode, allowedTestPhones, randomCode };
}
function configured() {
    if (instance) return instance;
    const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env;
    if (!url || !anon || !service) throw new Error('Chưa cấu hình Supabase Auth trên máy chủ.');
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(url, service, options);
    const { createGuestAccountLink } = require('./guest_account_link');
    const { cookieConfiguration } = require('./guest_commerce');
    instance = createCustomerAuth({ admin, guestLink: createGuestAccountLink({ admin, ...cookieConfiguration() }), clientFactory: token => createClient(url, anon, {
        ...options, ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {})
    }), ...runtimeMode() });
    return instance;
}
module.exports = { createCustomerAuth, validPassword, phoneLocal, runtimeMode };
for (const name of ['guest', 'lookup', 'guestRecords', 'login', 'requestOtp', 'completeOtp', 'me', 'changePassword']) {
    module.exports[name] = async (req, res) => {
        try {
            return await configured()[name](req, res);
        } catch (err) {
            console.error('[CustomerAuth Error]:', err?.message || err);
            return res.status(503).json({ success: false, message: 'Chưa cấu hình dịch vụ xác thực. Vui lòng liên hệ quản trị viên.' });
        }
    };
}
