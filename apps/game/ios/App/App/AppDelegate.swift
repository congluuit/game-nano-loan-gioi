import UIKit
import Capacitor
import FirebaseCore
import FirebaseMessaging

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate, MessagingDelegate {

    var window: UIWindow?

    /// Có GoogleService-Info.plist trong bundle thì bật Firebase. Thiếu file mà gọi FirebaseApp.configure() thì app văng,
    /// nên khi thiếu, push báo lỗi đăng ký cho plugin và game coi như không bật được thông báo.
    private var firebaseReady = false
    /// Token FCM đã gửi cho plugin gần nhất, để không báo trùng khi Firebase làm mới token.
    private var lastFcmToken: String?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            FirebaseApp.configure()
            Messaging.messaging().delegate = self
            firebaseReady = true
        }
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    // Push (@capacitor/push-notifications, platform/push-native.ts). Server gửi mọi tin native qua FCM HTTP v1
    // (apps/api/src/push/fcm.ts) nên cần token FCM, không phải token APNs: đưa token APNs cho Firebase Messaging, xin token
    // FCM rồi gửi chuỗi đó cho plugin (plugin nhận cả Data lẫn String, String thì giữ nguyên làm giá trị sự kiện registration).
    // Cần capability Push Notifications (App.entitlements có aps-environment) và khóa APNs .p8 tải lên Firebase.
    // Theo hướng dẫn "Using Push Notifications with Firebase in an iOS app" của Capacitor và tài liệu FCM cho Apple.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        guard firebaseReady else {
            let error = NSError(domain: "vn.nanoxeptran.game.push", code: 1,
                                userInfo: [NSLocalizedDescriptionKey: "Thiếu GoogleService-Info.plist, chưa bật được Firebase Messaging"])
            NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
            return
        }
        Messaging.messaging().apnsToken = deviceToken
        Messaging.messaging().token { [weak self] token, error in
            DispatchQueue.main.async {
                if let error = error {
                    NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
                } else if let token = token {
                    self?.lastFcmToken = token
                    NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: token)
                }
            }
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    // Firebase làm mới token FCM (cài lại app, khôi phục máy, token hết hạn): báo plugin như một lần đăng ký mới. Lúc chưa
    // có token APNs Firebase cũng có thể gọi hàm này; chỉ báo khi người chơi đã bật thông báo (đã có token trước đó).
    func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
        guard let token = fcmToken, let last = lastFcmToken, token != last else { return }
        lastFcmToken = token
        DispatchQueue.main.async {
            NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: token)
        }
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
