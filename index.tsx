// index.tsx - React Native Client for Object Detection with Socket.IO
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, Platform } from 'react-native';
import { Camera } from 'expo-camera';
import io, { Socket } from 'socket.io-client';

// Define types for Socket.IO communication
interface DetectionResult {
  class: string;
  class_ar: string;
  confidence: number;
  bbox: [number, number, number, number];
  area: number;
  distance?: number;
}

interface DetectionResponse {
  frame_id: number;
  detections: DetectionResult[];
  timestamp: number;
  error?: string;
}

// Use your PythonAnywhere URL
const SOCKET_URL = "https://techpioneers.pythonanywhere.com";

export default function RealTimeObjectDetection() {
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);
  const [cameraType, setCameraType] = useState<'back' | 'front'>('back');
  const [isDetecting, setIsDetecting] = useState(false);
  const [detections, setDetections] = useState<DetectionResult[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [fps, setFps] = useState(0);
  
  const cameraRef = useRef<Camera>(null);
  const socketRef = useRef<Socket | null>(null);
  const frameCount = useRef(0);
  const startTime = useRef(0);
  const frameId = useRef(0);

  // Initialize Socket.IO connection
  useEffect(() => {
    connectSocket();
    
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  const connectSocket = () => {
    try {
      console.log('Connecting to Socket.IO server at:', SOCKET_URL);
      socketRef.current = io(SOCKET_URL, {
        transports: ['websocket'],
        forceNew: true
      });
      
      socketRef.current.on('connect', () => {
        console.log('Connected to Socket.IO server');
        setIsConnected(true);
      });
      
      socketRef.current.on('connected', (data) => {
        console.log('Server connection confirmed:', data);
      });
      
      socketRef.current.on('processing_result', (response: DetectionResponse) => {
        try {
          if (response.error) {
            console.error('Server error:', response.error);
            Alert.alert('Server Error', response.error);
            return;
          }
          
          setDetections(response.detections);
          
          // Calculate FPS
          frameCount.current++;
          if (startTime.current === 0) {
            startTime.current = Date.now();
          } else if (Date.now() - startTime.current >= 1000) {
            setFps(Math.round(frameCount.current));
            frameCount.current = 0;
            startTime.current = Date.now();
          }
        } catch (error) {
          console.error('Error parsing Socket.IO message:', error);
        }
      });
      
      socketRef.current.on('connect_error', (error) => {
        console.error('Socket.IO connection error:', error);
        setIsConnected(false);
        Alert.alert('Connection Error', 'Failed to connect to server. Please check the URL and try again.');
      });
      
      socketRef.current.on('disconnect', () => {
        console.log('Socket.IO connection closed');
        setIsConnected(false);
        
        // Try to reconnect after 3 seconds if we were detecting
        if (isDetecting) {
          setTimeout(() => {
            connectSocket();
          }, 3000);
        }
      });
    } catch (error) {
      console.error('Error creating Socket.IO connection:', error);
    }
  };

  // Request camera permissions
  useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasCameraPermission(status === 'granted');
    })();
  }, []);

  const toggleDetection = () => {
    if (isDetecting) {
      setIsDetecting(false);
    } else {
      setIsDetecting(true);
      startDetection();
    }
  };

  const toggleCameraType = () => {
    setCameraType(currentType => currentType === 'back' ? 'front' : 'back');
  };

  const startDetection = async () => {
    if (!isDetecting || !socketRef.current || !socketRef.current.connected) {
      return;
    }

    try {
      if (cameraRef.current) {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.5,  // Reduced quality for faster transmission
          base64: true,
          skipProcessing: true,
        });

        if (photo.base64) {
          // Send frame to Socket.IO server
          socketRef.current.emit('process_frame', {
            frame_id: frameId.current++,
            image: photo.base64,
          });
        }
      }
    } catch (error) {
      console.error('Error capturing or sending frame:', error);
    }

    // Continue detection loop
    if (isDetecting) {
      setTimeout(startDetection, 200); // Reduced to 200ms for better performance
    }
  };

  const speakDetection = (detection: DetectionResult) => {
    // Implement text-to-speech for detection results
    let message = detection.class_ar;
    if (detection.distance) {
      message += ` على بعد ${detection.distance.toFixed(1)} متر`;
    }
    
    // You would integrate with a TTS library here
    console.log("Speaking:", message);
  };

  // Auto-speak when new detections arrive
  useEffect(() => {
    if (detections.length > 0) {
      // Speak only the first detection to avoid too much talking
      speakDetection(detections[0]);
    }
  }, [detections]);

  const reconnect = () => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }
    connectSocket();
  };

  if (hasCameraPermission === null) {
    return (
      <View style={styles.centerContainer}>
        <Text>Requesting camera permission...</Text>
      </View>
    );
  }
  
  if (hasCameraPermission === false) {
    return (
      <View style={styles.centerContainer}>
        <Text>No access to camera</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.cameraContainer}>
        <Camera
          ref={cameraRef}
          style={styles.camera}
          type={cameraType}
          ratio="16:9"
        />
        
        {/* Overlay for detection results */}
        <View style={styles.overlay}>
          {detections.map((detection, index) => (
            <View 
              key={index} 
              style={[
                styles.detectionBox,
                {
                  left: detection.bbox[0],
                  top: detection.bbox[1],
                  width: detection.bbox[2] - detection.bbox[0],
                  height: detection.bbox[3] - detection.bbox[1],
                }
              ]}
            >
              <Text style={styles.detectionText}>
                {detection.class_ar} ({detection.confidence.toFixed(2)})
                {detection.distance && ` - ${detection.distance.toFixed(1)}m`}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.controlsContainer}>
        <View style={styles.statusContainer}>
          <Text style={styles.statusText}>
            Status: {isConnected ? 'Connected' : 'Disconnected'}
          </Text>
          <Text style={styles.statusText}>FPS: {fps}</Text>
          <Text style={styles.statusText}>
            Detections: {detections.length}
          </Text>
          {!isConnected && (
            <TouchableOpacity onPress={reconnect}>
              <Text style={[styles.statusText, {color: '#4CAF50'}]}>Reconnect</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.buttonsContainer}>
          <TouchableOpacity
            style={[styles.button, isDetecting ? styles.stopButton : styles.startButton]}
            onPress={toggleDetection}
          >
            <Text style={styles.buttonText}>
              {isDetecting ? 'Stop Detection' : 'Start Detection'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.button}
            onPress={toggleCameraType}
          >
            <Text style={styles.buttonText}>Switch Camera</Text>
          </TouchableOpacity>
        </View>

        {detections.length > 0 && (
          <View style={styles.resultsContainer}>
            <Text style={styles.resultsTitle}>Detection Results:</Text>
            {detections.map((detection, index) => (
              <TouchableOpacity 
                key={index} 
                style={styles.resultItem}
                onPress={() => speakDetection(detection)}
              >
                <Text style={styles.resultText}>
                  {detection.class_ar} ({detection.confidence.toFixed(2)}) - 
                  {detection.distance ? ` ${detection.distance.toFixed(1)}m` : ' N/A'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f2027',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'none',
  },
  detectionBox: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#FFD700',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    padding: 5,
    borderRadius: 5,
  },
  detectionText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  controlsContainer: {
    padding: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  statusContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  statusText: {
    color: 'white',
    fontSize: 14,
  },
  buttonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
  },
  button: {
    backgroundColor: 'rgba(255, 149, 0, 0.8)',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 25,
  },
  startButton: {
    backgroundColor: 'rgba(76, 217, 100, 0.8)',
  },
  stopButton: {
    backgroundColor: 'rgba(255, 59, 48, 0.8)',
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
  },
  resultsContainer: {
    marginTop: 10,
    padding: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 10,
  },
  resultsTitle: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 5,
  },
  resultItem: {
    paddingVertical: 5,
  },
  resultText: {
    color: 'white',
    fontSize: 14,
  },
});