@IsTest
private class LeadRoutingSeedTest {
    @IsTest
    static void testSeedDemoLeads() {
        User runUser = [
            SELECT Id
            FROM User
            WHERE Id = :UserInfo.getUserId()
            LIMIT 1
        ];
        System.runAs(runUser) {
            Test.startTest();
            LeadRoutingSeed.seedDemoLeads();
            Test.stopTest();

            Integer routedCount = [
                SELECT COUNT()
                FROM Lead
                WHERE Routing_Status__c = 'Routed'
            ];
            System.assertEquals(6, routedCount, 'Expected six routed demo leads');
        }
    }
}
