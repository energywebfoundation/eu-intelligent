import { wrapWithExpectedTemplate } from './template-wrapper.js';

export const buildTestEmailMail = () => {
  return wrapWithExpectedTemplate(/* html */ `
    <h3
      class="header"
    >
    Test Email from Intelligent App
    </h3>
    <p>
      <span class="unsafe-input">This is the content of a test email</span>
    </p>
  `);
};
