const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { chromium } = require(process.env.PAWPAL_PLAYWRIGHT || 'D:/Aboutme/Pawpal-infra/browser-check/node_modules/playwright');

const portal = 'my-client/pages/user';
const diary = `${portal}/modules/diary`;
const html = fs.readFileSync(`${diary}/diary.html`, 'utf8');
const script = fs.readFileSync(`${diary}/diary.js`, 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '');
const photo = 'data:image/png;base64,' + fs.readFileSync('my-client/assets/images/logo/Logo_pawpal.png', 'base64');

test('diary photo covers the sidebar and closes with Escape, backdrop, and button', async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
        const page = await browser.newPage();
        page.setDefaultTimeout(5000);
        await page.setContent(`<body class="user-portal-body">
            <button style="position:fixed;top:8px;left:8px;z-index:1000000">Tài khoản</button>
            <main style="position:relative;z-index:0">${html}</main></body>`);
        await page.addStyleTag({ path: `${portal}/user.css` });
        await page.addStyleTag({ path: `${diary}/diary.css` });
        await page.addStyleTag({ content: '.d-none { display: none !important; }' });
        await page.addScriptTag({ content: script });
        await page.evaluate(src => {
            document.querySelector('#diaryLoadingSkeleton').classList.add('d-none');
            document.querySelector('#diaryContent').classList.remove('d-none');
            setupDiaryImageModal();
            renderTimeline([{
                id: 'entry', status: 'Tiếp nhận bé', description: 'Ảnh tiếp nhận',
                timestamp: '2026-12-06T03:30:00Z', hasAttachments: true, imageUrls: [src]
            }]);
        }, photo);

        const trigger = page.locator('.story-photo-wrap');
        const modal = page.locator('#diaryImageModal');
        for (const viewport of [{ width: 1440, height: 810 }, { width: 375, height: 700 }, { width: 740, height: 350 }]) {
            await page.setViewportSize(viewport);
            await trigger.click();
            assert.ok(await modal.evaluate(element => element.matches(':modal') && document.elementFromPoint(10, 10) === element));
            assert.equal(await modal.evaluate(element => getComputedStyle(element, '::backdrop').backdropFilter), 'blur(8px)');
            await page.locator('#diaryModalImg').click();
            assert.ok(await modal.isVisible());
            await page.keyboard.press('Escape');
            assert.equal(await modal.isVisible(), false);
            assert.ok(await trigger.evaluate(element => document.activeElement === element));

            await trigger.click();
            await page.mouse.click(10, 10);
            assert.equal(await modal.isVisible(), false);

            await trigger.click();
            await page.locator('#diaryModalClose').click();
            assert.equal(await modal.isVisible(), false);
        }
    } finally {
        await browser.close();
    }
});
