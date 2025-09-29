// index.js
const express = require('express');
const puppeteer = require('puppeteer');
const path = require('path');

const app = express();

// 提供静态文件服务（为了前端页面）
app.use(express.static('public'));

// 重用同一個 browser 實例（效能較好）
let browserPromise = null;
async function getBrowser() {
    if (!browserPromise) {
        browserPromise = puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox'] // 容器常需
        });
    }
    return browserPromise;
}

// 直接寫在代碼裡的 HTML 模板
const sampleHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>測試 PDF</title>
  <style>
    body { font-family: Arial, "Microsoft YaHei", sans-serif; padding: 20px; }
    h1 { color: #2e6da4; }
    table { border-collapse: collapse; width: 100%; margin-top: 20px; }
    th, td { border: 1px solid #ddd; padding: 8px; }
    th { background: #f5f5f5; }
  </style>
</head>
<body>
  <h1>報表標題：測試 PDF</h1>
  <p>這是一段靜態 HTML 內容，直接寫在程式碼裡，不用從 req 傳進來。</p>
  <table>
    <tr>
      <th>項目</th>
      <th>數量</th>
      <th>價格</th>
    </tr>
    <tr>
      <td>產品 A</td>
      <td>2</td>
      <td>$100</td>
    </tr>
    <tr>
      <td>產品 B</td>
      <td>5</td>
      <td>$250</td>
    </tr>
  </table>
</body>
</html>
`;

// 首页路由
app.get('/', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <title>HTML 转 PDF 服务</title>
            <style>
                body { 
                    font-family: Arial, "Microsoft YaHei", sans-serif; 
                    max-width: 800px; 
                    margin: 50px auto; 
                    padding: 20px;
                    background: #f5f5f5;
                }
                .container {
                    background: white;
                    padding: 30px;
                    border-radius: 10px;
                    box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                }
                h1 { color: #2e6da4; text-align: center; }
                .btn {
                    display: inline-block;
                    padding: 12px 24px;
                    background: #2e6da4;
                    color: white;
                    text-decoration: none;
                    border-radius: 5px;
                    margin: 10px;
                    transition: background 0.3s;
                }
                .btn:hover { background: #1e4d72; }
                .preview {
                    border: 1px solid #ddd;
                    padding: 20px;
                    margin: 20px 0;
                    background: #fafafa;
                    border-radius: 5px;
                }
            </style>
        </head>
        <body>
            <div class="container">
                <h1>HTML 转 PDF 服务</h1>
                <p>点击下面的按钮来下载 PDF 文件：</p>
                
                <div style="text-align: center;">
                    <a href="/pdf" class="btn">📄 下载 PDF</a>
                    <a href="/pdf/preview" class="btn">👁 预览 HTML</a>
                </div>
                
                <div class="preview">
                    <h3>将要转换的内容预览：</h3>
                    <p>• 包含中文字体支持</p>
                    <p>• A4 纸张格式</p>
                    <p>• 包含表格和样式</p>
                    <p>• 自动下载为 PDF 文件</p>
                </div>
            </div>
        </body>
        </html>
    `);
});

// GET /pdf/preview - 预览 HTML 内容
app.get('/pdf/preview', (req, res) => {
    res.send(sampleHtml);
});

// GET /pdf - 生成并下载 PDF
app.get('/pdf', async (req, res) => {
    const filename = `document_${new Date().toISOString().slice(0,10)}.pdf`;
    let page;
    try {
        const browser = await getBrowser();
        page = await browser.newPage();
        
        // 设置页面内容
        await page.setContent(sampleHtml, { 
            waitUntil: 'networkidle0',
            timeout: 30000 
        });
        
        // 设置为屏幕媒体类型以获得更好的打印效果
        await page.emulateMediaType('print');

        const pdfBuffer = await page.pdf({
            format: 'A4',
            printBackground: true,
            preferCSSPageSize: false,
            margin: { 
                top: '20mm', 
                bottom: '20mm', 
                left: '15mm', 
                right: '15mm' 
            },
            displayHeaderFooter: true,
            headerTemplate: '<div></div>',
            footerTemplate: '<div style="font-size:10px;margin:0 auto;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>'
        });

        // 设置响应头以强制下载
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Content-Length': pdfBuffer.length,
            'Cache-Control': 'no-cache'
        });
        
        console.log(`PDF 生成成功: ${filename}, 大小: ${pdfBuffer.length} bytes`);
        res.send(pdfBuffer);
        
    } catch (err) {
        console.error('生成 PDF 错误:', err);
        res.status(500).json({ 
            error: '生成 PDF 失败', 
            details: err.message,
            timestamp: new Date().toISOString()
        });
    } finally {
        if (page) {
            try { 
                await page.close(); 
                console.log('页面已关闭');
            } catch (e) {
                console.error('关闭页面时出错:', e);
            }
        }
    }
});

// 關閉 server / browser 的善後
const port = process.env.PORT || 3000;
const server = app.listen(port, () => console.log(`Server listening on ${port}`));
process.on('SIGINT', async () => {
    console.log('SIGINT: closing...');
    server.close();
    if (browserPromise) {
        try { (await browserPromise).close(); } catch (e) {}
    }
    process.exit(0);
});
