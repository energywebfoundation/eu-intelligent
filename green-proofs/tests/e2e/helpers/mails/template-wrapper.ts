export const wrapWithExpectedTemplate = (content: string) => {
  return `
    <!doctype html>
    <html
      xmlns="http://www.w3.org/1999/xhtml"
      xmlns:v="urn:schemas-microsoft-com:vml"
      xmlns:o="urn:schemas-microsoft-com:office:office"
    >
      <head>
        <meta charset="utf-8">
        <meta
          http-equiv="X-UA-Compatible"
          content="IE=edge"
        >
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, user-scalable=yes"
        >
        <meta
          name="format-detection"
          content="telephone=no, date=no, address=no, email=no, url=no"
        >
        <meta name="x-apple-disable-message-reformatting">
        <link
          href="https://fonts.googleapis.com/css2?family=Geist&display=swap"
          rel="stylesheet"
          type="text/css"
        >
        <title>
        </title>
        <!--[if mso]>
        <noscript>
        <xml>
        <o:OfficeDocumentSettings>
          <o:AllowPNG/>
          <o:PixelsPerInch>96</o:PixelsPerInch>
        </o:OfficeDocumentSettings>
        </xml>
        </noscript>
        <![endif]-->
      </head>
      <body class="body">
        <table
          class="table"
          align="center"
          role="presentation"
        >
          <tr>
            <td style="height: 64px;">
              &nbsp;
            </td>
          </tr>
          <tr>
            <td class="content-cell">
              ${content}
            </td>
          </tr>
          <tr>
            <td class="footer-cell">
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
};
