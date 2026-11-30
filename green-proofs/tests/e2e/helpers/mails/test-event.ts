import { wrapWithExpectedTemplate } from './template-wrapper.js';

export const buildTestEventMail = () => {
  return wrapWithExpectedTemplate(/* html */ `
    <h3
      class="header"
    >
    Test Email from Intelligent App
    </h3>
    <p>
      <span class="unsafe-input">This is the content of the event: Email caused by an event.</span>
    </p>
  `);
};
