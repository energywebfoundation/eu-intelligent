import { type Views as CommonViews } from '@energywebfoundation/generic-green-proofs-test-common';
import { type Page } from '@playwright/test';

export class Views {
  public constructor(
    public readonly page: Page,
    private readonly commonViews: CommonViews,
  ) {}

  public get testPage() {
    const locator = this.page.getByTestId('test-page');
    return {
      buttons: {
        getStatus: locator.getByRole('button', { name: 'Get Status' }),
        sendEmail: locator.getByRole('button', { name: 'Send Test Email' }),
        sendEvent: locator.getByRole('button', { name: 'Send Test Event' }),
      },
      inputs: {
        overrideStatus: locator.getByRole('textbox', { name: 'overrideStatus (query)' }),
        overrideName: locator.getByRole('textbox', { name: 'overrideName (body)' }),
        emailAddress: locator.getByRole('textbox', { name: 'emailAddress', exact: true }),
        eventEmailAddress: locator.getByRole('textbox', { name: 'eventEmailAddress', exact: true }),
      },
      results: {
        status: locator.getByTestId('status-result'),
        email: locator.getByTestId('email-result'),
        event: locator.getByTestId('event-result'),
      },
    };
  }
}
