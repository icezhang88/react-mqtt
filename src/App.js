import React, { useState, useEffect, useRef } from 'react';
import mqtt from 'mqtt';
// 引入 antd 组件和样式
import { 
  Layout, Card, Input, Button, Typography, Space, 
  Tag, Divider, Form, Row, Col, Checkbox, Collapse 
} from 'antd';
import 'antd/dist/reset.css'; // antd 重置样式

// 从Input中解构出TextArea
const { TextArea } = Input;
// 解构 Collapse 组件（Panel 为折叠面板项）
const { Panel } = Collapse;
// 解构 antd 组件，简化使用
const { Title, Text } = Typography;
const { Header, Content } = Layout;

const MQTTClient = () => {
  // 状态管理 - 新增发送主题状态
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [message, setMessage] = useState('');
  const [receivedMessages, setReceivedMessages] = useState([]);
  const [filteredMessages, setFilteredMessages] = useState([]);
  const [subscribeTopic, setSubscribeTopic] = useState('JQadmin'); // 接收/订阅主题
  const [publishTopic, setPublishTopic] = useState('JQadmin'); // 发送/发布主题
  const [filterDeviceName, setFilterDeviceName] = useState('9KTGUzXA8CufDiHt4Cyo');
  const [filterType, setFilterType] = useState('realtime'); // 默认筛选realtime类型
  const [useDeviceFilter, setUseDeviceFilter] = useState(true); // 是否启用设备筛选
  const [useTypeFilter, setUseTypeFilter] = useState(true); // 是否启用类型筛选
  const [clientOptions, setClientOptions] = useState({
    host: 'sensor.bodyta.com',
    port: 8083,
    path: '/mqtt',
    clientId: `react-mqtt--${Math.random().toString(16).substr(2, 8)}`
  });
  
  // MQTT客户端实例引用
  const clientRef = useRef(null);

  // 当收到新消息或筛选条件变化时，更新筛选后的消息列表
  useEffect(() => {
    let result = [...receivedMessages];
    
    // 应用设备筛选
    if (useDeviceFilter && filterDeviceName) {
      result = result.filter(msg => {
        try {
          const parsed = JSON.parse(msg.message);
          return parsed.deviceName === filterDeviceName;
        } catch (e) {
          return false;
        }
      });
    }
    
    // 应用类型筛选
    if (useTypeFilter && filterType) {
      result = result.filter(msg => {
        try {
          const parsed = JSON.parse(msg.message);
          return parsed.type === filterType;
        } catch (e) {
          return false;
        }
      });
    }
    
    setFilteredMessages(result);
  }, [receivedMessages, filterDeviceName, useDeviceFilter, filterType, useTypeFilter]);

  // 连接到MQTT服务器
  const connect = () => {
    if (clientRef.current) {
      clientRef.current.end();
    }

    // 构建连接URL
    const { host, port, path, clientId } = clientOptions;
    const url = `ws://${host}:${port}${path}`;

    // 连接选项
    const options = {
      clientId,
      clean: true,
      connectTimeout: 4000,
      username: '', // 如有需要添加用户名
      password: '', // 如有需要添加密码
      reconnectPeriod: 1000,
    };

    // 创建客户端实例并连接
    clientRef.current = mqtt.connect(url, options);
    
    // 连接成功回调
    clientRef.current.on('connect', () => {
      setConnectionStatus('connected');
      console.log('Connected to MQTT broker');
      
      // 订阅接收主题
      if (subscribeTopic) {
        clientRef.current.subscribe(subscribeTopic, (err) => {
          if (!err) {
            console.log(`Subscribed to topic: ${subscribeTopic}`);
          } else {
            console.error('Failed to subscribe:', err);
          }
        });
      }
    });

    // 接收消息回调
    clientRef.current.on('message', (receivedTopic, payload) => {
      const msg = payload.toString();
      const newMsg = { 
        topic: receivedTopic, 
        message: msg, 
        time: new Date() 
      };
      console.log(`Received message from ${receivedTopic}: ${msg}`);
      setReceivedMessages(prev => [...prev, newMsg]);
    });

    // 连接错误回调
    clientRef.current.on('error', (err) => {
      console.error('Connection error:', err);
      setConnectionStatus('error');
      clientRef.current.end();
    });

    // 重连回调
    clientRef.current.on('reconnect', () => {
      setConnectionStatus('reconnecting');
    });

    // 断开连接回调
    clientRef.current.on('close', () => {
      setConnectionStatus('disconnected');
      console.log('Disconnected from MQTT broker');
    });
  };

  const disconnect = () => {
    if (clientRef.current) {
      clientRef.current.end();
      clientRef.current = null;
    }
  };

  // 发送消息 - 使用独立的发送主题
  const sendMessage = () => {
    if (!clientRef.current || connectionStatus !== 'connected' || !message || !publishTopic) {
      return;
    }

    clientRef.current.publish(publishTopic, message, (err) => {
      if (err) {
        console.error('Failed to publish message:', err);
      } else {
        console.log(`Published message to ${publishTopic}: ${message}`);
        setMessage(''); // 清空输入框
      }
    });
  };

  // 清除所有消息
  const clearMessages = () => {
    setReceivedMessages([]);
    setFilteredMessages([]);
  };

  // 组件卸载时断开连接
  useEffect(() => {
    return () => {
      if (clientRef.current) {
        clientRef.current.end();
      }
    };
  }, []);

  // 根据连接状态获取对应的 Tag 颜色
  const getStatusColor = () => {
    switch (connectionStatus) {
      case 'connected': return 'success';
      case 'reconnecting': return 'processing';
      case 'error': return 'error';
      default: return 'default';
    }
  };

  // 格式化接收的消息为文本框显示内容
  const formatReceivedMessages = () => {
    return filteredMessages
      .slice(-20) // 显示最近20条消息
      .map(msg => 
        `[${msg.time.toLocaleTimeString()}] [${msg.topic}] : ${msg.message}`
      )
      .join('\n'); // 换行分隔每条消息
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {/* 页面头部 - 标题和连接状态 */}
      <Header style={{ background: '#fff', padding: '16px', borderBottom: '1px solid #e8e8e8' }}>
        <Space direction="horizontal" size="large" align="center" wrap>
          <Title level={2} style={{ margin: 0 }}>MQTT Client (Ant Design)</Title>
          <Space align="center">
            <Text>Connection Status:</Text>
            <Tag color={getStatusColor()} size="large">
              {connectionStatus.toUpperCase()}
            </Tag>
          </Space>
          <Tag color="green">
            订阅主题: {subscribeTopic}
          </Tag>
          {useDeviceFilter && filterDeviceName && (
            <Tag color="blue">
              设备筛选: {filterDeviceName}
            </Tag>
          )}
          {useTypeFilter && filterType && (
            <Tag color="purple">
              类型筛选: {filterType}
            </Tag>
          )}
        </Space>
      </Header>

      {/* 主内容区域 */}
      <Content style={{ flex: 1, display: 'flex', padding: '24px' }}>
        <Row gutter={[24, 24]} style={{ width: '100%', display: 'flex', flex: 1 }}>
          {/* 左侧折叠配置区 */}
          <Col xs={24} md={5} style={{ display: 'flex', flexDirection: 'column' }}>
            <Card bordered={true} style={{ flex: 1 }}>
              {/* Collapse 折叠面板：默认只展开第一个面板（连接设置） */}
              <Collapse defaultActiveKey={['1']} bordered={false}>
                {/* 1. 连接设置面板 - 包含订阅主题 */}
                <Panel header="1. 连接设置" key="1" style={{ marginBottom: '8px' }}>
                  <Form layout="vertical" style={{ marginTop: 8 }}>
                    <Form.Item label="Host">
                      <Input 
                        value={clientOptions.host} 
                        onChange={(e) => setClientOptions({...clientOptions, host: e.target.value})} 
                        placeholder="Enter broker host"
                      />
                    </Form.Item>
                    <Form.Item label="Port">
                      <Input 
                        type="number"
                        value={clientOptions.port} 
                        onChange={(e) => setClientOptions({...clientOptions, port: parseInt(e.target.value)})} 
                        placeholder="Enter port"
                      />
                    </Form.Item>
                    <Form.Item label="Path">
                      <Input 
                        value={clientOptions.path} 
                        onChange={(e) => setClientOptions({...clientOptions, path: e.target.value})} 
                        placeholder="Enter MQTT path"
                      />
                    </Form.Item>
                    <Form.Item label="Client ID">
                      <Input 
                        value={clientOptions.clientId} 
                        readOnly 
                        style={{ backgroundColor: '#f5f5f5' }}
                      />
                    </Form.Item>
                    {/* 订阅主题（接收消息的主题） */}
                    <Form.Item label="订阅主题 (接收消息)">
                      <Input 
                        value={subscribeTopic} 
                        onChange={(e) => setSubscribeTopic(e.target.value)} 
                        placeholder="Enter subscribe topic"
                      />
                    </Form.Item>

                    <Space direction="horizontal" style={{ width: '100%', justifyContent: 'space-between' }}>
                      <Button 
                        type="primary" 
                        onClick={connect} 
                        disabled={connectionStatus === 'connected'}
                        block
                      >
                        Connect
                      </Button>
                      <Button 
                        danger 
                        onClick={disconnect} 
                        disabled={connectionStatus !== 'connected'}
                        block
                      >
                        Disconnect
                      </Button>
                    </Space>
                  </Form>
                </Panel>

                {/* 2. 消息筛选面板 */}
                <Panel header="2. 消息筛选" key="2" style={{ marginBottom: '8px' }}>
                  <Form layout="vertical" style={{ marginTop: 8 }}>
                    <Form.Item label="Device Name Filter">
                      <Input 
                        value={filterDeviceName} 
                        onChange={(e) => setFilterDeviceName(e.target.value)} 
                        placeholder="Enter device name to filter"
                        disabled={!useDeviceFilter}
                      />
                    </Form.Item>
                    <Form.Item>
                      <Checkbox 
                        checked={useDeviceFilter} 
                        onChange={(e) => setUseDeviceFilter(e.target.checked)}
                      >
                        Enable device filter
                      </Checkbox>
                    </Form.Item>
                    
                    <Divider style={{ margin: '12px 0' }} />
                    
                    <Form.Item label="Message Type Filter">
                      <Input 
                        value={filterType} 
                        onChange={(e) => setFilterType(e.target.value)} 
                        placeholder="Enter message type to filter"
                        disabled={!useTypeFilter}
                      />
                    </Form.Item>
                    <Form.Item>
                      <Checkbox 
                        checked={useTypeFilter} 
                        onChange={(e) => setUseTypeFilter(e.target.checked)}
                      >
                        Enable type filter
                      </Checkbox>
                    </Form.Item>
                    
                    <Button 
                      danger 
                      onClick={clearMessages}
                      block
                      style={{ marginTop: 12 }}
                    >
                      Clear All Messages
                    </Button>
                  </Form>
                </Panel>

                {/* 3. 消息发送面板 - 包含独立的发送主题 */}
                <Panel header="3. 消息发送" key="3">
                  <Form layout="vertical" style={{ marginTop: 8 }}>
                    {/* 发送主题（独立于接收主题） */}
                    <Form.Item label="发送主题 (目标主题)">
                      <Input 
                        value={publishTopic} 
                        onChange={(e) => setPublishTopic(e.target.value)} 
                        placeholder="Enter publish topic"
                      />
                    </Form.Item>
                    <Form.Item label="Message">
                      <Input 
                        value={message} 
                        onChange={(e) => setMessage(e.target.value)} 
                        placeholder="Enter message"
                        onPressEnter={sendMessage}
                      />
                    </Form.Item>
                    <Button 
                      type="primary" 
                      onClick={sendMessage} 
                      disabled={connectionStatus !== 'connected'}
                      block
                    >
                      Send Message
                    </Button>
                  </Form>
                </Panel>
              </Collapse>
            </Card>
          </Col>

          {/* 右侧消息区 */}
          <Col xs={24} md={19} style={{ display: 'flex' }}>
            <Card title="Received Messages" bordered={true} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
                {useDeviceFilter && useTypeFilter ? 
                  `显示设备 ${filterDeviceName || '未指定'} 且类型为 ${filterType || '未指定'} 的消息 (最多20条)` :
                  useDeviceFilter ?
                  `只显示设备 ${filterDeviceName || '未指定'} 的消息 (最多20条)` :
                  useTypeFilter ?
                  `只显示类型为 ${filterType || '未指定'} 的消息 (最多20条)` :
                  '显示所有消息 (最多20条)'
                }
              </Text>
              
              <TextArea
                value={formatReceivedMessages()}
                readOnly
                autoSize={{ minRows: 10, maxRows: 30 }}
                placeholder={
                  useDeviceFilter && useTypeFilter ? 
                  "暂无符合设备和类型筛选条件的消息..." :
                  useDeviceFilter ?
                  "暂无符合设备筛选条件的消息..." :
                  useTypeFilter ?
                  "暂无符合类型筛选条件的消息..." :
                  "暂无消息..."
                }
                style={{ 
                  backgroundColor: '#fafafa', 
                  fontFamily: 'monospace',
                  flex: 1,
                  resize: 'none'
                }}
              />
              
              <Divider style={{ margin: '16px 0 0 0' }} />
              <Text type="secondary" size="small">
                最后更新: {filteredMessages.length ? new Date().toLocaleTimeString() : '从未'}
                <span> | 总消息数: {receivedMessages.length} | 筛选后: {filteredMessages.length}</span>
              </Text>
            </Card>
          </Col>
        </Row>
      </Content>
    </Layout>
  );
};

export default MQTTClient;
    