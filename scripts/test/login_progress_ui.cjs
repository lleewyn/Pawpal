const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { chromium } = require(process.env.PAWPAL_PLAYWRIGHT || 'D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright');

const origin = 'http://localhost:41999';
const assets = path.resolve(__dirname, '../../my-client');
const root = path.resolve(__dirname, '../..');

async function serve(page) {
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        const send = (body, contentType = 'text/javascript') => route.fulfill({ body, contentType });
        const json = body => send(JSON.stringify(body), 'application/json');
        if (url.origin !== origin) {
            if (url.pathname.endsWith('/bootstrap.min.css')) {
                return send(fs.readFileSync(path.join(root, 'node_modules/bootstrap/dist/css/bootstrap.min.css')), 'text/css');
            }
            return route.abort();
        }
        switch (url.pathname) {
        case '/scripts/api/supabase-client.js':
            return send(`
                window.calls = [];
                window.gates = {};
                function waitFor(name) {
                    calls.push(name);
                    return new Promise(resolve => { gates[name] = resolve; });
                }
                window.SupabaseClient = {
                    auth: {
                        getSession: () => waitFor('existing-session'),
                        getUser: () => waitFor('verified-user'),
                        setSession: () => { calls.push('set-session'); return {error:null}; },
                        signInWithPassword: () => waitFor('staff-password'),
                        signOut: () => { calls.push('sign-out'); return {error:null}; }
                    },
                    rpc: name => waitFor(name)
                };`);
        case '/api/customer/auth/lookup':
            await page.evaluate(() => new Promise(resolve => { gates.lookup = resolve; }));
            return json({ success:true, exists:true, isTemporary:false });
        case '/api/customer/auth/login': {
            const valid = route.request().postDataJSON().password === 'Testpass1!';
            return json(valid ? { success:true, user:{ id:'customer',role:'customer' }, session:{ access_token:'fixture' } }
                : { success:false, message:'Thông tin đăng nhập không đúng.' });
        }
        case '/api/customer/guest/end':
            await page.evaluate(() => new Promise(resolve => { gates['guest-end'] = resolve; }));
            return json({success:true});
        case '/api/admin/auth/complete-password-change':
            assert.equal(route.request().headers().authorization, 'Bearer fixture');
            return json({success:true});
        case '/scripts/vendor/supabase.js':
        case '/api/admin-config':
        case '/scripts/shared/components.js':
        case '/scripts/shared/main.js':
        case '/scripts/shared/auth.js':
            return send('');
        case '/admin':
        case '/user':
            return send('<h1>Trang đích</h1>', 'text/html; charset=utf-8');
        }
        const pathname = {
            '/admin/login':'/pages/admin/login/login.html',
            '/login':'/pages/public/login/login.html'
        }[url.pathname] || url.pathname;
        const file = path.join(assets, pathname);
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
        const contentTypes = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript'};
        return send(fs.readFileSync(file), contentTypes[path.extname(file)] || 'application/octet-stream');
    });
}

test('customer can switch forms and start login while the old session check is pending', async () => {
    const browser = await chromium.launch({ channel:'chrome' });
    try {
        const page = await browser.newPage({ viewport:{width:390,height:844} });
        await serve(page);
        await page.goto(origin + '/login?action=register&redirect=%2Fuser');
        await page.clock.install();
        await page.locator('#registerName').waitFor({timeout:3000});
        await page.locator('#tabLogin').click();
        await page.locator('#loginPhone').fill('0912345678');
        await page.evaluate(() => gates['existing-session']({data:{session:{user:{id:'old'}}}}));
        await page.waitForFunction(() => calls.includes('verified-user'));
        await page.evaluate(() => gates['verified-user']({data:{user:{id:'old'}}}));
        assert.equal(await page.locator('#loginPhone').isVisible(), true);
        assert.equal(await page.evaluate(() => calls.filter(call => call === 'existing-session').length), 1);
        const next = page.locator('#btnLoginContinue');
        await next.click();
        await page.waitForFunction(() => gates.lookup);
        assert.equal((await next.textContent()).trim(), 'Đang kiểm tra số điện thoại…');
        await page.clock.fastForward(5100);
        assert.equal(await page.locator('#authActionStatus').textContent(), 'Kết nối đang chậm, vui lòng chờ.');
        await page.evaluate(() => gates.lookup());
        const password = page.locator('#loginPassword');
        const submit = page.locator('#btnLoginSubmit');
        await password.fill('wrong');
        await submit.click();
        await page.getByText('Thông tin đăng nhập không đúng.', {exact:true}).waitFor();
        assert.equal(await submit.isEnabled(), true);

        await password.fill('Testpass1!');
        await submit.click();
        await page.waitForFunction(() => gates['guest-end']);
        assert.equal(await submit.getAttribute('aria-busy'), 'true');
        assert.equal((await submit.textContent()).trim(), 'Đang thiết lập phiên…');
        assert.equal(await page.evaluate(() => calls.includes('set-session')), false);
        await page.evaluate(() => gates['guest-end']());
        await page.waitForURL('**/user');
    } finally { await browser.close(); }
});

test('admin login shows credential and permission stages, blocks duplicate requests and redirects', async () => {
    const browser = await chromium.launch({ channel:'chrome' });
    try {
        const page = await browser.newPage({ viewport:{width:1440,height:900} });
        await serve(page);
        await page.goto(origin + '/admin/login');
        await page.locator('#inputAdminEmail').fill('staff@example.test');
        await page.locator('#inputAdminPassword').fill('Testpass1!');
        const submit = page.locator('#btnSubmitAdminLogin');
        await submit.click();
        await page.waitForFunction(() => gates['staff-password']);
        assert.equal(await submit.textContent(), 'Đang xác thực…');
        await page.locator('#formAdminLogin').dispatchEvent('submit');
        assert.equal(await page.evaluate(() => calls.filter(call => call === 'staff-password').length), 1);
        await page.evaluate(() => gates['staff-password']({data:{user:{id:'auth-staff'}}}));
        await page.waitForFunction(() => gates.get_staff_login_context);
        assert.equal(await submit.textContent(), 'Đang kiểm tra quyền truy cập…');
        const navigating = page.waitForURL('**/admin#tab-dashboard');
        await page.evaluate(() => gates.get_staff_login_context({data:{is_staff:true,is_active:true,staff:{
            id:'staff', auth_user_id:'auth-staff', must_change_password:false,
            access_roles:['STAFF'], permission_codes:['workspace.read']
        }}}));
        await navigating;
    } finally { await browser.close(); }
});

test('staff first login still requires a password change before entering admin', async () => {
    const browser = await chromium.launch({ channel:'chrome' });
    try {
        const page = await browser.newPage();
        await serve(page);
        await page.goto(origin + '/admin/login');
        await page.locator('#inputAdminEmail').fill('staff@example.test');
        await page.locator('#inputAdminPassword').fill('Temporary1!');
        await page.locator('#btnSubmitAdminLogin').click();
        const resolveCredentials = () => gates['staff-password']({data:{user:{id:'auth-staff',email:'staff@example.test'}}});
        await page.waitForFunction(() => gates['staff-password']);
        await page.evaluate(resolveCredentials);
        const resolvePermissions = mustChange => gates.get_staff_login_context({data:{is_staff:true,is_active:true,staff:{
            id:'staff', auth_user_id:'auth-staff', must_change_password:mustChange,
            access_roles:['STAFF'], permission_codes:['workspace.read']
        }}});
        await page.waitForFunction(() => gates.get_staff_login_context);
        await page.evaluate(resolvePermissions, true);
        await page.locator('#inputNewPassword').fill('NewPass1!');
        await page.locator('#inputConfirmPassword').fill('NewPass1!');
        assert.equal(new URL(page.url()).pathname, '/admin/login');
        await page.locator('#btnSubmitChangePass').click();
        await page.waitForFunction(() => gates['existing-session']);
        await page.evaluate(() => gates['existing-session']({data:{session:{access_token:'fixture'}}}));
        await page.waitForFunction(() => calls.filter(call => call === 'staff-password').length === 2);
        await page.evaluate(resolveCredentials);
        await page.waitForFunction(() => calls.filter(call => call === 'get_staff_login_context').length === 2);
        const navigating = page.waitForURL('**/admin#tab-dashboard');
        await page.evaluate(resolvePermissions, false);
        await navigating;
    } finally { await browser.close(); }
});
