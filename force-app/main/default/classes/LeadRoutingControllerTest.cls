@IsTest
private class LeadRoutingControllerTest {
    @IsTest
    static void testGetRoutedLeads() {
        User runUser = createRunAsUser();
        System.runAs(runUser) {
            insert new List<Lead>{
                new Lead(
                    LastName = 'Routed Lead',
                    Company = 'Routed Co',
                    Routing_Region__c = 'USA_East',
                    Routing_Status__c = 'Routed'
                ),
                new Lead(
                    LastName = 'Unassigned Lead',
                    Company = 'Open Co',
                    Routing_Status__c = 'Unassigned'
                )
            };

            Test.startTest();
            List<Lead> routed = LeadRoutingController.getRoutedLeads();
            Test.stopTest();

            System.assertEquals(1, routed.size(), 'Expected one routed lead');
            System.assertEquals('Routed', routed[0].Routing_Status__c);
        }
    }

    @IsTest
    static void testRefreshLeads() {
        User runUser = createRunAsUser();
        System.runAs(runUser) {
            insert new List<Lead>{
                new Lead(
                    LastName = 'Routed Lead',
                    Company = 'Routed Co',
                    Routing_Region__c = 'USA_West',
                    Routing_Status__c = 'Routed'
                ),
                new Lead(
                    LastName = 'Unassigned Lead',
                    Company = 'Open Co',
                    Routing_Status__c = 'Unassigned'
                )
            };

            Test.startTest();
            List<Lead> routed = LeadRoutingController.refreshLeads();
            Test.stopTest();

            System.assertEquals(1, routed.size(), 'Expected one routed lead');
            System.assertEquals('Routed', routed[0].Routing_Status__c);
        }
    }

    private static User createRunAsUser() {
        Profile standardProfile = [
            SELECT Id
            FROM Profile
            WHERE Name = 'Standard User'
            LIMIT 1
        ];
        User runUser = new User(
            Alias = 'lruser',
            Email = 'lruser@example.com',
            EmailEncodingKey = 'UTF-8',
            LastName = 'Routing',
            LanguageLocaleKey = 'en_US',
            LocaleSidKey = 'en_US',
            ProfileId = standardProfile.Id,
            TimeZoneSidKey = 'America/Los_Angeles',
            Username = 'lruser' + DateTime.now().getTime() + '@example.com'
        );
        insert runUser;
        return runUser;
    }
}
